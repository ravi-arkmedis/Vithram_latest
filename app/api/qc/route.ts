import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { applyGrnAcceptanceToInventory } from '@/lib/qc/apply-grn-acceptance'
import { isWholeNumberUom } from '@/lib/grn-receipts'
import { syncJoCompletionHistory, joIdOfGrn } from '@/lib/job-order-completion-history'
import { lineReadyQty, type GrnLineQtyFields } from '@/lib/grn-stock'
import { findRawMaterialTestingLineIds, findOrdinaryProcessedLineIds } from '@/lib/qc/raw-material-testing-server'

const RAW_MATERIAL_ROUTE_MESSAGE =
  'Raw Material receipts are tested only in Raw Material Testing. Their stock is received heat by heat from Stores > Raw Material Receiving, not from QC Inspection.'

/**
 * Splits a GRN's lines for the ordinary QC screen. Raw-material lines that still belong to testing are removed from the
 * ordinary lines. Raw-material lines already processed through the ordinary path stay visible, read-only, as exceptions.
 */
type RawMaterialRouting = {
  /** Lines handled only in Raw Material Testing (not shown or saveable in ordinary QC). */
  testing: Record<string, any>[]
  /** Lines already processed through ordinary QC / stock: shown read-only for reconciliation. */
  exceptionIds: Set<string>
}

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

/** Maps a `grn` row's own workflow status onto the WO-style Pending/Pass/Fail vocabulary. */
function grnInspectionStatus(grnStatus: string | null): 'Pending' | 'Pass' | 'Fail' {
  if (grnStatus === 'Accepted' || grnStatus === 'Partially Accepted') return 'Pass'
  if (grnStatus === 'Rejected') return 'Fail'
  return 'Pending'
}

/** Item lines of the given GRNs (empty when the line-level columns/table are not available). */
async function loadGrnLines(
  service: ReturnType<typeof getServiceClient>,
  grnIds: string[],
): Promise<Map<string, Record<string, any>[]>> {
  const byGrn = new Map<string, Record<string, any>[]>()
  for (let i = 0; i < grnIds.length; i += 100) {
    const { data, error } = await service
      .from('grn_line_items')
      .select('*')
      .in('grn_id', grnIds.slice(i, i + 100))
      .order('created_at')
    if (error) continue
    for (const l of data ?? []) {
      const list = byGrn.get(l.grn_id) ?? []
      list.push(l)
      byGrn.set(l.grn_id, list)
    }
  }
  return byGrn
}

const round3 = (n: unknown) => Math.round((Number(n) || 0) * 1000) / 1000

/** Roles that may record QC results, plus anyone the owner explicitly assigned the QC Inspection screen. */
const QC_EDIT_ROLES = ['owner', 'incoming_qc', 'final_qc', 'qms']
const QC_SCREEN_KEY = '/dashboard/quality-inspection'

async function canEditQc(service: ReturnType<typeof getServiceClient>, userId: string): Promise<boolean> {
  const { data: profile } = await service.from('profiles').select('role').eq('id', userId).maybeSingle()
  if (profile?.role && QC_EDIT_ROLES.includes(profile.role)) return true
  const { data: assigned } = await service
    .from('user_screen_access')
    .select('screen_key')
    .eq('user_id', userId)
    .eq('screen_key', QC_SCREEN_KEY)
    .maybeSingle()
  return !!assigned
}

type GrnTrace = {
  jo_number: string | null
  wo_number: string | null
  process: string | null
  missing: string[]
  /** STORES | NEXT_PROCESS | UNKNOWN, derived from the linked JO / WO routing. Undefined until script 140 is run. */
  destination?: string
  next_process_used?: boolean
  destination_note?: string | null
  /** Rework Reference of a rework-return GRN; null on an original receipt. */
  rework_reference?: string | null
  /** True only when every source link resolved (script 184 grn_jo_trace). QC saving is blocked otherwise. */
  resolved?: boolean
  /** FINAL = last operation of the Work Order's saved route; NEXT_PROCESS = an intermediate operation. */
  output_mode?: 'FINAL' | 'NEXT_PROCESS' | null
  next_operation?: string | null
  /** Set when the receipt is final but Stores cannot add it yet (non-blocking note). */
  stores_note?: string | null
  /** Per Item line: accepted quantity already used by next-operation sendings and still available for them. */
  line_info?: Record<string, { next_used_qty: number; ready_next_qty: number }>
}

const SETUP_PENDING_REASON =
  'Job Order receipt QC database update is pending: run scripts/184_qc_jo_receipts_rejection_breakup.sql in Supabase first.'

/** Linked Job Order, Work Order and process of Job Order receipts. A missing link is reported, never invented. */
async function loadJoTraces(
  service: ReturnType<typeof getServiceClient>,
  grns: Record<string, any>[],
): Promise<Map<string, GrnTrace>> {
  const traces = new Map<string, GrnTrace>()
  const joGrns = grns.filter(g => g.source_type === 'JO')
  if (joGrns.length === 0) return traces

  const joIds = [...new Set(joGrns.map(g => g.source_id).filter(Boolean))]
  const joMap = new Map<string, Record<string, any>>()
  if (joIds.length > 0) {
    const { data } = await service.from('job_orders').select('*').in('id', joIds)
    for (const jo of data ?? []) joMap.set(jo.id, jo)
  }
  const woIds = [...new Set([...joMap.values()].map(jo => jo.work_order_id).filter(Boolean))]
  const woMap = new Map<string, string | null>()
  if (woIds.length > 0) {
    const { data } = await service.from('work_orders').select('id,wo_number').in('id', woIds)
    for (const wo of data ?? []) woMap.set(wo.id, wo.wo_number ?? null)
  }

  for (const g of joGrns) {
    const jo = g.source_id ? joMap.get(g.source_id) : undefined
    const missing: string[] = []
    const woNumber = jo?.work_order_id ? (woMap.get(jo.work_order_id) ?? null) : null
    const process =
      [jo?.operation_code, jo?.operation_name].filter(Boolean).join(' - ') || jo?.operation_to_be_done || null
    if (!jo) missing.push('The linked Job Order could not be found.')
    else {
      if (!woNumber) missing.push('No Work Order is linked to this Job Order.')
      if (!process) missing.push('No process is recorded on this Job Order.')
    }
    traces.set(g.id, { jo_number: jo?.jo_number ?? g.source_reference_no ?? null, wo_number: woNumber, process, missing })
  }

  // Exact source resolution (GRN -> sending -> JO -> exact WO operation -> that WO's saved route).
  // Nothing is guessed: when a link is missing the reasons are reported and QC saving is blocked.
  await Promise.all(
    joGrns.map(async g => {
      const trace = traces.get(g.id)
      if (!trace) return
      const { data: t, error: traceErr } = await service.rpc('grn_jo_trace', { p_grn_id: g.id })
      if (traceErr || !t) {
        trace.resolved = false
        trace.process = null
        trace.wo_number = null
        trace.missing = [SETUP_PENDING_REASON]
        return
      }
      const reasons: string[] = Array.isArray(t.reasons) ? t.reasons.map(String) : []
      trace.resolved = t.resolved === true
      trace.missing = reasons
      trace.jo_number = t.jo_number ?? g.source_reference_no ?? null
      trace.wo_number = t.wo_number ?? null
      trace.process = t.op_resolved
        ? [t.operation_code, t.operation_name].filter(Boolean).join(' - ') || null
        : null
      trace.rework_reference = t.rework_reference ?? null
      trace.output_mode = t.output_mode ?? null
      trace.next_operation = t.next_operation ?? null
      const info: Record<string, { next_used_qty: number; ready_next_qty: number }> = {}
      for (const li of Array.isArray(t.lines) ? t.lines : []) {
        info[String(li.line_id)] = {
          next_used_qty: Number(li.next_used_qty) || 0,
          ready_next_qty: Number(li.ready_next_qty) || 0,
        }
      }
      trace.line_info = info

      // Existing Stores destination check (script 140): still decides what Stores may add for a final operation.
      const { data: dest } = await service.rpc('grn_jo_destination', { p_grn_id: g.id })
      if (dest) {
        trace.destination = dest.destination
        trace.next_process_used = dest.next_process_used === true
        trace.destination_note = dest.reason ?? null
        if (t.output_mode === 'FINAL' && dest.destination !== 'STORES') {
          trace.stores_note = dest.reason ?? 'Stores cannot add this output from this receipt yet.'
        }
      }
    }),
  )
  return traces
}

/** Received quantity of a QC-required Item line that still has no Accepted/Rejected result. */
const awaitingQty = (l: Record<string, any>) =>
  Math.max(0, round3(l.received_qty) - round3(round3(l.accepted_qty) + round3(l.rejected_qty)))

/**
 * QC-screen row for a goods receipt. A GRN that has Item lines is inspected item by item
 * (line_flow); older GRNs without lines keep the original whole-GRN behaviour.
 * `qc_state` is the list status: Pending QC while any QC-required Item still has uninspected
 * quantity, QC Done once every QC-required Item is fully classified as Accepted + Rejected.
 */
function buildGrnQcRow(
  g: Record<string, any>,
  lines: Record<string, any>[],
  trace: GrnTrace | null = null,
  exceptionIds: Set<string> = new Set(),
): Record<string, any> {
  let inspectionStatus: 'Pending' | 'Pass' | 'Fail' = grnInspectionStatus(g.status)
  let qcState: 'Pending QC' | 'QC Done' = inspectionStatus === 'Pending' ? 'Pending QC' : 'QC Done'
  let goodQty = Number(g.accepted_qty) || Number(g.received_qty) || 0
  let rejectedQty = Number(g.rejected_qty) || 0
  let awaitingTotal = 0
  let qcUomMixed = false
  let qcUom: string | null = null
  const lineFlow = lines.length > 0
  const isJo = g.source_type === 'JO'
  const intermediateOutput = isJo && trace?.output_mode === 'NEXT_PROCESS'
  const joNotToStores = isJo && (intermediateOutput || (!!trace?.destination && trace.destination !== 'STORES'))
  // A Job Order receipt can be saved only when its source (sending, JO, exact operation, route) resolved.
  const joBlocked = isJo && trace?.resolved !== true
  const { line_info: lineInfo, ...traceOut } = trace ?? ({} as GrnTrace)

  if (lineFlow) {
    // Raw-material exceptions (already processed through the ordinary path) are read-only and stay out of QC totals.
    const qcLines = lines.filter(l => l.qc_required === true && !exceptionIds.has(l.id))
    goodQty = qcLines.reduce((s, l) => s + (Number(l.accepted_qty) || 0), 0)
    rejectedQty = qcLines.reduce((s, l) => s + (Number(l.rejected_qty) || 0), 0)
    awaitingTotal = qcLines.reduce((s, l) => s + awaitingQty(l), 0)
    const uoms = new Set(qcLines.map(l => String(l.uom ?? '').trim().toLowerCase()))
    qcUomMixed = uoms.size > 1
    qcUom = qcUomMixed ? null : (qcLines[0]?.uom ?? null)
    const onlyExceptions = qcLines.length === 0 && lines.some(l => exceptionIds.has(l.id))
    qcState = onlyExceptions || (qcLines.length > 0 && qcLines.every(l => awaitingQty(l) === 0)) ? 'QC Done' : 'Pending QC'
    const statusQty = onlyExceptions
      ? lines.filter(l => exceptionIds.has(l.id)).reduce((s, l) => s + (Number(l.accepted_qty) || 0), 0)
      : goodQty
    inspectionStatus = qcState === 'QC Done' ? (statusQty > 0 ? 'Pass' : 'Fail') : 'Pending'
  }

  return {
    id: g.id,
    record_type: g.source_type, // 'JO' | 'PO'
    wo_number: g.grn_number,
    work_order_id: null,
    operation_no: null,
    operation_name: g.source_type === 'JO' ? 'Job Work Receipt' : 'Goods Receipt',
    work_center_code: g.source_reference_no,
    machine_name: null,
    operator_name: g.inspector_name,
    shift: null,
    session_date: g.grn_date,
    good_qty: goodQty,
    rejected_qty: rejectedQty,
    balance_qty: Number(g.pending_qty) || 0,
    inspection_status: inspectionStatus,
    qc_state: qcState,
    source_reference_no: g.source_reference_no ?? null,
    rework_qty: 0,
    reject_reason: g.rejection_reason,
    sent_to_qc: true,
    qc_required: true,
    updated_at: g.updated_at,
    grn_number: g.grn_number,
    received_qty: Number(g.received_qty) || 0,
    supplier_name: g.supplier_name,
    source_type: g.source_type ?? null,
    inspector_name: g.inspector_name ?? null,
    invoice_number: g.invoice_number ?? null,
    invoice_date: g.invoice_date ?? null,
    vehicle_no: g.vehicle_no ?? null,
    dc_number: g.dc_number ?? null,
    destination: g.destination ?? null,
    received_by_name: g.received_by_name ?? null,
    receipt_remarks: g.remarks ?? null,
    trace: trace ? traceOut : null,
    rework_reference: trace?.rework_reference ?? null,
    jo_output_mode: isJo ? (trace?.output_mode ?? null) : null,
    qc_blocked: joBlocked,
    qc_blocked_reasons: joBlocked ? (trace?.missing?.length ? trace.missing : [SETUP_PENDING_REASON]) : [],
    ...(lineFlow
      ? {
          line_flow: true,
          item_count: lines.length,
          first_item_code: lines[0].item_code ?? null,
          first_item_name: lines[0].item_name ?? null,
          qc_uom_mixed: qcUomMixed,
          qc_uom: qcUom,
          awaiting_qty: awaitingTotal,
          lines: lines.map(l => {
            const info = lineInfo?.[l.id]
            const accepted = Number(l.accepted_qty) || 0
            const nextUsed = info?.next_used_qty ?? 0
            const reworkSent = Number(l.rework_sent_qty) || 0
            const stockUsed = Number(l.stock_received_qty) || 0
            // Which source used this line decides the lock message; protection applies to this line only.
            const lockReason: 'STOCK' | 'REWORK_SENT' | 'NEXT_OPERATION' | 'NEXT_PROCESS' | null =
              stockUsed > 0 ? 'STOCK'
              : reworkSent > 0 ? 'REWORK_SENT'
              : nextUsed > 0 ? 'NEXT_OPERATION'
              : isJo && trace?.next_process_used === true && accepted > 0 ? 'NEXT_PROCESS'
              : null
            return {
            id: l.id,
            item_code: l.item_code,
            item_name: l.item_name,
            uom: l.uom,
            received_qty: Number(l.received_qty) || 0,
            qc_required: typeof l.qc_required === 'boolean' ? l.qc_required : null,
            inspection_status: l.inspection_status ?? 'Pending',
            accepted_qty: Number(l.accepted_qty) || 0,
            rejected_qty: Number(l.rejected_qty) || 0,
            awaiting_qty: l.qc_required === true ? awaitingQty(l) : 0,
            qc_remarks: l.qc_remarks ?? null,
            stock_received_qty: Number(l.stock_received_qty) || 0,
            // Ready to Add = QC-cleared Accepted Qty - Received into Stock Qty; none for JO returns that do not go to Stores.
            // Never ready from the ordinary path for a raw-material exception, nor for a JO receipt whose source link is unresolved.
            ready_qty: joNotToStores || joBlocked || exceptionIds.has(l.id) ? 0 : lineReadyQty(l as GrnLineQtyFields),
            rm_exception: exceptionIds.has(l.id),
            // Intermediate operation: accepted quantity still available for the next-operation sending.
            ready_next_qty: intermediateOutput && l.qc_required === true
              ? (info ? info.ready_next_qty : Math.max(0, accepted - nextUsed))
              : null,
            rework_qty: Number(l.rework_qty) || 0,
            non_reusable_qty: Number(l.non_reusable_qty) || 0,
            // Saved results of this line can no longer be reduced once stock, rework or the next operation has used it.
            used_downstream: lockReason !== null,
            lock_reason: lockReason,
          }}),
        }
      : {}),
    work_order: {
      wo_number: g.grn_number,
      component_code: g.component_code,
      component_name: g.component_name,
      drawing_no: g.source_reference_no,
      work_order_qty: Number(g.po_jo_qty) || 0,
      completed_qty: Number(g.received_qty) || 0,
      rejected_qty: rejectedQty,
      qc_status: g.status,
      priority: null,
      due_date: null,
    },
  }
}

// GET /api/qc — unifies every item awaiting quality inspection across the
// app: production WIP sessions (Work Orders), and goods receipts against
// Job Orders and Purchase Orders (the `grn` table). Approving or rejecting
// any of them here writes back to that record's own table, so the result
// stays in sync with the Work Order Operations, Job Order and Purchase
// Order screens, and — on acceptance — Inventory Levels.
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const status = searchParams.get('status') // 'Pending' | 'Pass' | 'Fail' | null = all
  const recordType = searchParams.get('type') // 'WO' | 'JO' | 'PO' | null = all

  const service = getServiceClient()

  // ── Work Orders — production WIP sessions sent to QC ──
  let woEnriched: Record<string, unknown>[] = []
  if (!recordType || recordType === 'WO') {
    let query = service
      .from('wip_production_sessions')
      .select('*')
      .eq('sent_to_qc', true)
      .order('updated_at', { ascending: false })

    if (status && status !== 'All') query = query.eq('inspection_status', status)

    const { data: sessions, error } = await query
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    const woIds = [...new Set((sessions ?? []).map(s => s.work_order_id).filter(Boolean))]
    let woMap: Record<string, Record<string, unknown>> = {}
    if (woIds.length > 0) {
      const { data: wos } = await service
        .from('work_orders')
        .select('id,wo_number,component_code,component_name,drawing_no,work_order_qty,completed_qty,rejected_qty,qc_status,priority,due_date')
        .in('id', woIds)
      for (const wo of wos ?? []) woMap[wo.id] = wo
    }

    woEnriched = (sessions ?? []).map(s => ({
      ...s,
      record_type: 'WO',
      qc_state: !s.inspection_status || s.inspection_status === 'Pending' ? 'Pending QC' : 'QC Done',
      work_order: woMap[s.work_order_id] ?? null,
    }))
  }

  // ── Job Orders & Purchase Orders — goods receipts pending inspection ──
  let grnEnriched: Record<string, unknown>[] = []
  if (!recordType || recordType === 'JO' || recordType === 'PO') {
    let query = service
      .from('grn')
      .select('*')
      .in('source_type', recordType ? [recordType] : ['JO', 'PO'])
      .order('updated_at', { ascending: false })

    const { data: grns, error } = await query
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    const linesByGrn = await loadGrnLines(service, (grns ?? []).map(g => g.id))
    const traceByGrn = await loadJoTraces(service, grns ?? [])

    // Raw Material receipts belong to Raw Material Testing. Lines not yet processed through the ordinary path are
    // removed from this list; lines already processed stay visible (read-only) as exceptions.
    const allLines = [...linesByGrn.values()].flat()
    let testingLineIds: Set<string>
    let exceptionLineIds: Set<string>
    try {
      testingLineIds = await findRawMaterialTestingLineIds(service, grns ?? [], allLines)
      exceptionLineIds = await findOrdinaryProcessedLineIds(service, allLines.filter(l => testingLineIds.has(l.id)))
    } catch (e: any) {
      return NextResponse.json({ error: e?.message || 'Unable to classify Raw Material receipt lines.' }, { status: 500 })
    }
    const ordinaryLinesOf = (grnId: string) =>
      (linesByGrn.get(grnId) ?? []).filter(l => !testingLineIds.has(l.id) || exceptionLineIds.has(l.id))

    grnEnriched = (grns ?? [])
      // Drafts never appear. A GRN with Item lines is listed once created, and only if some Item requires QC
      // outside Raw Material Testing (or holds a raw-material exception that needs reconciliation).
      .filter(g => {
        if (g.status === 'Draft') return false
        const all = linesByGrn.get(g.id)
        if (!all || all.length === 0) return true
        return ordinaryLinesOf(g.id).some(l => l.qc_required === true)
      })
      .map(g => buildGrnQcRow(g, ordinaryLinesOf(g.id), traceByGrn.get(g.id) ?? null, exceptionLineIds))
      .filter(g => !status || status === 'All' || g.inspection_status === status)
  }

  const enriched = [...woEnriched, ...grnEnriched].sort((a, b) =>
    String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')),
  )

  const kpis = {
    total:    enriched.length,
    pending:  enriched.filter(s => !s.inspection_status || s.inspection_status === 'Pending').length,
    passed:   enriched.filter(s => s.inspection_status === 'Pass').length,
    failed:   enriched.filter(s => s.inspection_status === 'Fail').length,
    rework:   enriched.filter(s => Number(s.rework_qty) > 0).length,
  }

  return NextResponse.json({ sessions: enriched, kpis, can_edit_qc: await canEditQc(service, user.id) })
}

// PATCH /api/qc — approve or reject an inspection
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  // body: { id, inspection_status: 'Pass'|'Fail', rework_qty?, reject_reason?, inspector_notes?, record_type? }
  // The per-item GRN save ('save_line_qc') derives the status from the saved lines, so it needs only the id.
  const isLineQcSave = body.action === 'save_line_qc'
  if (!body.id || (!isLineQcSave && !body.inspection_status))
    return NextResponse.json({ error: 'id and inspection_status required' }, { status: 400 })

  const service = getServiceClient()

  // ── Job Order / Purchase Order goods receipt — update the `grn` row
  // directly so the result stays in sync with the Goods Receipt Notes
  // screen, the source Job Order / Purchase Order, and Inventory Levels. ──
  if (body.record_type === 'JO' || body.record_type === 'PO') {
    if (!(await canEditQc(service, user.id))) {
      return NextResponse.json({ error: 'You are not authorised to record QC results.' }, { status: 403 })
    }

    // GRN with Item lines: QC results are saved item by item. Saving never changes inventory -
    // Stores adds the cleared quantities with "Receive into Stock" on the GRN.
    if (body.action === 'save_line_qc') {
      // QC owns only Inspector Name and the per-Item results. Any receipt field in the request
      // (for example from a stale open form) is refused rather than silently applied or dropped.
      const allowedBody = ['id', 'record_type', 'action', 'inspector_name', 'lines']
      const allowedLine = ['id', 'accepted_qty', 'rejected_qty', 'qc_remarks', 'correction_reason', 'expected_accepted', 'expected_rejected', 'rework_qty', 'non_reusable_qty', 'expected_rework', 'expected_non_reusable']
      const strayBody = Object.keys(body).filter(k => !allowedBody.includes(k))
      const strayLine = (Array.isArray(body.lines) ? body.lines : []).flatMap((l: any) =>
        Object.keys(l ?? {}).filter(k => !allowedLine.includes(k)),
      )
      if (strayBody.length > 0 || strayLine.length > 0) {
        return NextResponse.json(
          { error: 'Receipt details cannot be changed from QC Inspection. Only Inspector Name and the QC results can be saved here.' },
          { status: 400 },
        )
      }
      if (String(body.inspector_name ?? '').trim() === '') {
        return NextResponse.json({ error: 'Inspector Name is required.' }, { status: 400 })
      }

      // Job Order receipts are saved only when the exact source (sending, JO, Work Order operation, route) resolves.
      const isJoReceipt = body.record_type === 'JO'
      if (isJoReceipt) {
        const { data: joTrace, error: joTraceErr } = await service.rpc('grn_jo_trace', { p_grn_id: body.id })
        if (joTraceErr || !joTrace) {
          return NextResponse.json({ error: SETUP_PENDING_REASON }, { status: 500 })
        }
        if (joTrace.resolved !== true) {
          const why = Array.isArray(joTrace.reasons) ? joTrace.reasons.join(' ') : 'The source could not be resolved.'
          return NextResponse.json(
            { error: `This Job Order receipt cannot be inspected until its source links are resolved. ${why}` },
            { status: 400 },
          )
        }
      }

      const { data: grnLines, error: linesErr } = await service
        .from('grn_line_items')
        .select('*')
        .eq('grn_id', body.id)
      if (linesErr) return NextResponse.json({ error: linesErr.message }, { status: 500 })
      const lineById = new Map((grnLines ?? []).map(l => [l.id, l]))

      // Raw Material lines are never saved through ordinary QC: testing lines belong to Raw Material Testing,
      // and lines already processed through the ordinary path are read-only exceptions.
      if (body.record_type === 'PO') {
        const { data: grnRow, error: grnRowErr } = await service.from('grn').select('id, source_type, status').eq('id', body.id).maybeSingle()
        if (grnRowErr || !grnRow) return NextResponse.json({ error: grnRowErr?.message || 'GRN not found.' }, { status: 500 })
        try {
          const rmIds = await findRawMaterialTestingLineIds(service, [grnRow], grnLines ?? [])
          const submittedIds = (Array.isArray(body.lines) ? body.lines : []).map((r: any) => String(r?.id))
          const blockedLine = submittedIds.find((id: string) => rmIds.has(id))
          if (blockedLine) {
            const item = lineById.get(blockedLine)?.item_code ?? 'This item'
            return NextResponse.json({ error: `${item}: ${RAW_MATERIAL_ROUTE_MESSAGE}` }, { status: 400 })
          }
        } catch (e: any) {
          return NextResponse.json({ error: e?.message || 'Unable to verify the Item Type of the received items. Nothing was saved.' }, { status: 500 })
        }
      }

      const submitted: Record<string, unknown>[] = []
      for (const raw of Array.isArray(body.lines) ? body.lines : []) {
        const line = lineById.get(String(raw?.id))
        if (!line) return NextResponse.json({ error: 'An item line was not found on this GRN.' }, { status: 400 })
        if (line.qc_required !== true) {
          return NextResponse.json({ error: `${line.item_code} does not require QC, so no QC result can be recorded for it.` }, { status: 400 })
        }
        const blank = (v: unknown) => v === null || v === undefined || String(v).trim() === ''
        if (blank(raw.accepted_qty) || blank(raw.rejected_qty)) {
          return NextResponse.json({ error: `Enter both Accepted Qty and Rejected Qty for ${line.item_code}.` }, { status: 400 })
        }
        const acc = Number(raw.accepted_qty)
        const rej = Number(raw.rejected_qty)
        for (const [label, n] of [['Accepted Qty', acc], ['Rejected Qty', rej]] as const) {
          if (!Number.isFinite(n) || n < 0) {
            return NextResponse.json({ error: `${line.item_code}: ${label} must be zero or more.` }, { status: 400 })
          }
          if (Number(n.toFixed(3)) !== n) {
            return NextResponse.json({ error: `${line.item_code}: ${label} allows at most 3 decimal places.` }, { status: 400 })
          }
          if (isWholeNumberUom(line.uom) && !Number.isInteger(n)) {
            return NextResponse.json({ error: `${line.item_code}: ${label} must be a whole number for this UOM.` }, { status: 400 })
          }
        }
        if (round3(acc + rej) > round3(line.received_qty)) {
          return NextResponse.json(
            { error: `${line.item_code}: Accepted Qty + Rejected Qty cannot be more than the Received Qty (${round3(line.received_qty)}).` },
            { status: 400 },
          )
        }
        const remarks = String(raw.qc_remarks ?? '').trim() || null
        if (rej > round3(line.rejected_qty) && !remarks) {
          return NextResponse.json(
            { error: `${line.item_code}: QC Remarks are required to explain the rejected quantity.` },
            { status: 400 },
          )
        }
        // Rejection breakup (Job Order receipts only): Rework Qty + Non-reusable Qty = Rejected Qty.
        let rework: number | null = null
        let nonReusable: number | null = null
        if (isJoReceipt) {
          rework = blank(raw.rework_qty) ? null : Number(raw.rework_qty)
          nonReusable = blank(raw.non_reusable_qty) ? null : Number(raw.non_reusable_qty)
          if (rej === 0) {
            rework = rework ?? 0
            nonReusable = nonReusable ?? 0
            if (rework !== 0 || nonReusable !== 0) {
              return NextResponse.json(
                { error: `${line.item_code}: Rework Qty and Non-reusable Qty must be 0 when Rejected Qty is 0.` },
                { status: 400 },
              )
            }
          } else {
            if (rework === null || nonReusable === null) {
              return NextResponse.json(
                { error: `${line.item_code}: enter Rework Qty and Non-reusable Qty - together they must equal the Rejected Qty.` },
                { status: 400 },
              )
            }
            for (const [label, n] of [['Rework Qty', rework], ['Non-reusable Qty', nonReusable]] as const) {
              if (!Number.isFinite(n) || n < 0) {
                return NextResponse.json({ error: `${line.item_code}: ${label} must be zero or more.` }, { status: 400 })
              }
              if (Number(n.toFixed(3)) !== n) {
                return NextResponse.json({ error: `${line.item_code}: ${label} allows at most 3 decimal places.` }, { status: 400 })
              }
              if (isWholeNumberUom(line.uom) && !Number.isInteger(n)) {
                return NextResponse.json({ error: `${line.item_code}: ${label} must be a whole number for this UOM.` }, { status: 400 })
              }
            }
            if (round3(rework + nonReusable) !== round3(rej)) {
              return NextResponse.json(
                { error: `${line.item_code}: Rework Qty (${rework}) + Non-reusable Qty (${nonReusable}) must equal the Rejected Qty (${rej}).` },
                { status: 400 },
              )
            }
          }
        } else if (!blank(raw.rework_qty) || !blank(raw.non_reusable_qty)) {
          return NextResponse.json(
            { error: `${line.item_code}: Rework Qty and Non-reusable Qty apply to Job Order receipts only.` },
            { status: 400 },
          )
        }

        const correctionReason = String(raw.correction_reason ?? '').trim() || null
        const isCorrection =
          acc < round3(line.accepted_qty) ||
          rej < round3(line.rejected_qty) ||
          (isJoReceipt &&
            ((rework ?? 0) < round3(line.rework_qty ?? 0) || (nonReusable ?? 0) < round3(line.non_reusable_qty ?? 0)))
        if (isCorrection && !correctionReason) {
          return NextResponse.json(
            { error: `${line.item_code}: a Correction Reason is required to change an already-saved result.` },
            { status: 400 },
          )
        }
        const expectedAcc = blank(raw.expected_accepted) ? null : Number(raw.expected_accepted)
        const expectedRej = blank(raw.expected_rejected) ? null : Number(raw.expected_rejected)
        const expectedRework = blank(raw.expected_rework) ? null : Number(raw.expected_rework)
        const expectedNonReusable = blank(raw.expected_non_reusable) ? null : Number(raw.expected_non_reusable)
        submitted.push({
          id: line.id,
          accepted_qty: acc,
          rejected_qty: rej,
          qc_remarks: remarks,
          correction_reason: correctionReason,
          expected_accepted: expectedAcc,
          expected_rejected: expectedRej,
          ...(isJoReceipt
            ? {
                rework_qty: rework,
                non_reusable_qty: nonReusable,
                expected_rework: expectedRework,
                expected_non_reusable: expectedNonReusable,
              }
            : {}),
        })
      }

      const { data: profile } = await service.from('profiles').select('name').eq('id', user.id).maybeSingle()
      const { error: rpcErr } = await service.rpc('grn_save_qc', {
        p_grn_id: body.id,
        p_inspector_name: String(body.inspector_name ?? '').trim(),
        p_lines: submitted,
        p_user_id: user.id,
        p_user_name: profile?.name || user.email || null,
      })
      if (rpcErr) {
        const missingFn = /grn_save_qc|could not find the function/i.test(rpcErr.message) && !/Rework Qty|Item .* does not/i.test(rpcErr.message)
        return NextResponse.json(
          {
            error: missingFn
              ? 'GRN database update is pending: run scripts/121, 138, 139 and 140 (grn_qc_and_receive_into_stock, allow_partial, qc_audit_and_rejection_remarks, qc_corrections_and_jo_destination) in Supabase first.'
              : rpcErr.message,
          },
          { status: missingFn ? 500 : 400 },
        )
      }

      if (isJoReceipt) {
        const correctionReasons = submitted
          .map(s => String(s.correction_reason ?? '').trim())
          .filter(Boolean)
        await syncJoCompletionHistory(service, await joIdOfGrn(service, body.id), {
          source: 'QC result saved',
          reason: correctionReasons.length > 0 ? `QC correction: ${correctionReasons.join('; ')}` : null,
        })
      }

      // Accounts Debit Note Follow-up: one entry per saved Non-reusable result (idempotent; script 192).
      // Runs only after a successful QC save and never fails or rolls back the QC save itself.
      let debitNoteWarning: string | null = null
      if (isJoReceipt) {
        try {
          const { error: syncErr } = await service.rpc('jo_nonreusable_debit_sync', { p_grn_id: body.id })
          if (syncErr) {
            debitNoteWarning = /jo_nonreusable_debit_sync|could not find the function/i.test(syncErr.message)
              ? 'QC results were saved, but the Accounts Debit Note Follow-up entry was not created: run scripts/192_qc_non_reusable_debit_note_followups.sql in Supabase, then save QC Results again.'
              : `QC results were saved, but the Accounts Debit Note Follow-up entry could not be created: ${syncErr.message}`
          }
        } catch (err) {
          debitNoteWarning = `QC results were saved, but the Accounts Debit Note Follow-up entry could not be created: ${err instanceof Error ? err.message : 'unknown error'}`
        }
      }

      const { data: savedGrn, error: grnErr } = await service.from('grn').select('*').eq('id', body.id).single()
      if (grnErr) return NextResponse.json({ error: grnErr.message }, { status: 500 })
      const allSavedLines = (await loadGrnLines(service, [body.id])).get(body.id) ?? []
      let savedLines = allSavedLines
      let savedExceptionIds = new Set<string>()
      try {
        const testingIds = await findRawMaterialTestingLineIds(service, [savedGrn], allSavedLines)
        savedExceptionIds = await findOrdinaryProcessedLineIds(service, allSavedLines.filter(l => testingIds.has(l.id)))
        savedLines = allSavedLines.filter(l => !testingIds.has(l.id) || savedExceptionIds.has(l.id))
      } catch {
        // The save already succeeded; fall back to the unfiltered lines rather than failing the response.
      }
      const savedTrace = (await loadJoTraces(service, [savedGrn])).get(savedGrn.id) ?? null
      return NextResponse.json({
        session: buildGrnQcRow(savedGrn, savedLines, savedTrace, savedExceptionIds),
        ...(debitNoteWarning ? { debit_note_warning: debitNoteWarning } : {}),
      })
    }

    // Job Order receipts are never approved/rejected as a whole: that would reject the full receipt or add stock directly.
    if (body.record_type === 'JO') {
      return NextResponse.json(
        { error: 'Job Order receipts are inspected item by item with Save QC Results. This receipt has no Item lines to inspect.' },
        { status: 400 },
      )
    }

    // A GRN with Item lines is never approved/rejected as a whole - that would post stock on QC save.
    const { count: lineCount } = await service
      .from('grn_line_items')
      .select('id', { count: 'exact', head: true })
      .eq('grn_id', body.id)
    if ((lineCount ?? 0) > 0) {
      return NextResponse.json(
        { error: 'This GRN is inspected item by item. Save the QC results for each Item instead.' },
        { status: 400 },
      )
    }

    // This screen only ever approves or rejects a receipt in full — partial
    // acceptance is still available from the Goods Receipt Notes screen itself.
    const grnStatus =
      body.inspection_status === 'Pass' ? 'Accepted' :
      body.inspection_status === 'Fail' ? 'Rejected' : 'Inspected'

    const acceptedQty = Number(body.accepted_qty ?? 0)
    const rejectedQty = Number(body.rejected_qty ?? 0)

    const updateFields: Record<string, unknown> = {
      status: grnStatus,
      updated_by: user.id,
    }
    if (body.inspection_status === 'Pass') updateFields.accepted_qty = acceptedQty
    if (body.inspection_status === 'Fail') {
      updateFields.rejected_qty = rejectedQty
      updateFields.rejection_reason = body.reject_reason ?? null
    }

    const { data: grn, error } = await service
      .from('grn')
      .update(updateFields)
      .eq('id', body.id)
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    if (grnStatus === 'Accepted') {
      if (grn.source_id) {
        const table    = grn.source_type === 'JO' ? 'job_orders' : 'purchase_orders'
        const qtyField = grn.source_type === 'JO' ? 'completed_qty' : 'received_qty'
        await service
          .from(table)
          .update({ [qtyField]: Number(grn.accepted_qty) || 0, updated_by: user.id })
          .eq('id', grn.source_id)
      }
      await applyGrnAcceptanceToInventory(service, grn, user.id)
    }

    return NextResponse.json({
      session: {
        id: grn.id,
        record_type: grn.source_type,
        wo_number: grn.grn_number,
        inspection_status: grnInspectionStatus(grn.status),
        good_qty: Number(grn.accepted_qty) || Number(grn.received_qty) || 0,
        rejected_qty: Number(grn.rejected_qty) || 0,
        balance_qty: Number(grn.pending_qty) || 0,
        reject_reason: grn.rejection_reason,
        rework_qty: 0,
        updated_at: grn.updated_at,
        grn_number: grn.grn_number,
        received_qty: Number(grn.received_qty) || 0,
        supplier_name: grn.supplier_name,
        work_order: {
          wo_number: grn.grn_number,
          component_code: grn.component_code,
          component_name: grn.component_name,
          drawing_no: grn.source_reference_no,
          work_order_qty: Number(grn.po_jo_qty) || 0,
          completed_qty: Number(grn.received_qty) || 0,
          rejected_qty: Number(grn.rejected_qty) || 0,
          qc_status: grn.status,
        },
      },
    })
  }

  // 1 — Update the WIP session
  const { data: session, error } = await service
    .from('wip_production_sessions')
    .update({
      inspection_status: body.inspection_status,
      rework_qty:        body.rework_qty        ?? 0,
      reject_reason:     body.reject_reason     ?? null,
      updated_by:        user.id,
    })
    .eq('id', body.id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // 2 — Roll up qc_status to work_orders
  if (session?.work_order_id) {
    const woQcStatus =
      body.inspection_status === 'Pass' ? 'Accepted' :
      body.inspection_status === 'Fail' ? 'Rejected' : 'Pending'

    // On Fail with rework_qty, also mark WO status as Rework
    const woStatusUpdate: Record<string, unknown> = {
      qc_status:  woQcStatus,
      updated_at: new Date().toISOString(),
    }
    if (body.inspection_status === 'Fail' && Number(body.rework_qty ?? 0) > 0) {
      woStatusUpdate.status = 'Rework'
    }

    await service
      .from('work_orders')
      .update(woStatusUpdate)
      .eq('id', session.work_order_id)
  }

  // 2b — On Fail with rework_qty > 0: create a rework_work_orders entry
  if (body.inspection_status === 'Fail' && Number(body.rework_qty ?? 0) > 0 && session?.work_order_id) {
    // Fetch WO for component details
    const { data: wo } = await service
      .from('work_orders')
      .select('wo_number,component_code,component_name,drawing_no,uom')
      .eq('id', session.work_order_id)
      .single()

    await service
      .from('rework_work_orders')
      .insert({
        original_work_order_id: session.work_order_id,
        original_wo_number:     wo?.wo_number        || null,
        original_session_id:    session.id,
        component_code:         wo?.component_code   || null,
        component_name:         wo?.component_name   || null,
        drawing_no:             wo?.drawing_no        || null,
        uom:                    wo?.uom              || null,
        operation_no:           session.operation_no  || null,
        operation_name:         session.operation_name || null,
        work_center_code:       session.work_center_code || null,
        rework_qty:             Number(body.rework_qty),
        rework_reason:          body.reject_reason   || null,
        rework_status:          'Pending',
        created_by:             user.id,
        updated_by:             user.id,
      })

    // Also mark the session rework_status
    await service
      .from('wip_production_sessions')
      .update({ rework_status: 'Pending' })
      .eq('id', session.id)
  }

  // 3 — On Pass: write a stores_transaction and increment inventory_items.current_stock
  if (body.inspection_status === 'Pass' && session?.work_order_id) {
    // Fetch the work order for component & inventory item linkage
    const { data: wo } = await service
      .from('work_orders')
      .select('wo_number,component_code,component_name,inventory_item_id,uom')
      .eq('id', session.work_order_id)
      .single()

    const acceptedQty = Number(session.good_qty ?? 0) - Number(session.rework_qty ?? 0)
    if (wo && acceptedQty > 0) {
      // Fetch current stock if inventory_item_id exists
      let stockBefore = 0
      if (wo.inventory_item_id) {
        const { data: inv } = await service
          .from('inventory_items')
          .select('current_stock')
          .eq('id', wo.inventory_item_id)
          .single()
        stockBefore = Number(inv?.current_stock ?? 0)
      }
      const stockAfter = stockBefore + acceptedQty

      // Insert stores transaction ledger entry
      await service
        .from('stores_transactions')
        .insert({
          transaction_type:    'QC_ACCEPTED',
          inventory_item_id:   wo.inventory_item_id || null,
          item_code:           wo.component_code    || null,
          item_name:           wo.component_name    || null,
          uom:                 wo.uom               || null,
          qty_change:          acceptedQty,
          stock_before:        stockBefore,
          stock_after:         stockAfter,
          source_type:         'WO',
          source_id:           session.work_order_id,
          source_reference_no: wo.wo_number         || null,
          work_order_id:       session.work_order_id,
          wo_number:           wo.wo_number          || null,
          store_location:      'RM Stores',
          remarks:             `QC Passed — session ${session.id}`,
          transaction_date:    new Date().toISOString().split('T')[0],
          created_by:          user.id,
        })

      // Increment inventory_items.current_stock if linked
      if (wo.inventory_item_id) {
        await service
          .from('inventory_items')
          .update({ current_stock: stockAfter })
          .eq('id', wo.inventory_item_id)
      }
    }
  }

  return NextResponse.json({ session })
}
