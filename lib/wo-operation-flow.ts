import type { SupabaseClient } from '@supabase/supabase-js'
import { deriveJoListStates, lineUnsentReworkQty, selectIn } from '@/lib/job-order-list-status'

// Read-only, per-operation view of a released Work Order. Everything comes from the Work Order's own fixed
// operation records and its linked Job Order / GRN / QC / onward-send / Stores records. Nothing is written
// and the current Component Routing Master is never read.

const TOL = 0.0005
const num = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}
const round3 = (n: number) => Number(n.toFixed(3))
const clean = (v: unknown) => {
  const s = String(v ?? '').trim()
  return s === '' ? null : s
}
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase()
const isMissingMessage = (m: string) => /does not exist|could not find|schema cache/i.test(m)

export type FlowNodeState = 'not_sent' | 'in_progress' | 'complete' | 'short_closed'

export interface FlowReturn {
  key: string
  grn_number: string | null
  rework_reference: string | null
  received_qty: number
  qc_required: boolean
  qc_resolved: boolean
  accepted_qty: number | null
  rework_qty: number | null
  non_reusable_qty: number | null
  pending_qc_qty: number
  /** Accepted pieces still available for the next operation (intermediate) or for Stores (final). */
  available_qty: number
}

export interface FlowJobOrder {
  id: string
  jo_number: string | null
  vendor: string | null
  status: string
  is_replacement: boolean
  sent: boolean
  sent_qty: number
  at_vendor_qty: number
  rework_sendings: { reference: string | null; qty: number }[]
  returns: FlowReturn[]
}

export interface FlowOperation {
  id: string
  seq_no: number
  operation_code: string
  operation_name: string
  work_center_code: string | null
  std_time_min: number
  setup_time_min: number
  job_orders: FlowJobOrder[]
  good_output: number
  at_vendor: number
  pending_qc: number
  rework_pending: number
  ready_qty: number
  is_final: boolean
  state: FlowNodeState
}

export interface WoOperationFlow {
  wo_qty: number
  uom: string | null
  short_closed: boolean
  operations: FlowOperation[]
  warnings: string[]
}

async function optionalSelectIn(
  service: SupabaseClient, table: string, columns: string, column: string, ids: string[],
): Promise<{ rows: any[]; failed: boolean }> {
  try {
    return { rows: await selectIn(service, table, columns, column, ids), failed: false }
  } catch (e: any) {
    if (isMissingMessage(String(e?.message ?? ''))) return { rows: [], failed: false }
    return { rows: [], failed: true }
  }
}

export async function loadWoOperationFlow(service: SupabaseClient, wo: any): Promise<WoOperationFlow> {
  const warnings: string[] = []
  const { data: opRows, error: opErr } = await service
    .from('work_order_routing_operations')
    .select('id, seq_no, operation_code, operation_name, work_center_code, std_time_min, setup_time_min')
    .eq('work_order_id', wo.id)
  if (opErr) throw new Error(opErr.message)
  const ops = ((opRows ?? []) as any[]).sort((a, b) => num(a.seq_no) - num(b.seq_no) || String(a.id).localeCompare(String(b.id)))
  const woQty = round3(num(wo.work_order_qty))
  const shortClosed = wo.short_closed === true
  const lastOpId = ops.length ? ops[ops.length - 1].id : null

  const jos = (await selectIn(service, 'job_orders', '*', 'work_order_id', [wo.id])).filter(j => norm(j.status) !== 'cancelled')
  const today = new Date().toISOString().slice(0, 10)
  const states = await deriveJoListStates(service, jos, today)
  const sentJos = jos.filter(j => states.get(j.id)?.list_status === 'In Progress' || states.get(j.id)?.list_status === 'Completed')
  const sentIds = sentJos.map(j => j.id as string)

  const entries = sentIds.length
    ? await selectIn(service, 'job_order_send_entries', 'id, job_order_id, qty', 'job_order_id', sentIds, q => q.eq('status', 'Active'))
    : []
  const grns = sentIds.length
    ? await selectIn(service, 'grn', '*', 'source_id', sentIds, q => q.eq('source_type', 'JO').neq('status', 'Draft'))
    : []
  const lines = grns.length ? await selectIn(service, 'grn_line_items', '*', 'grn_id', grns.map(g => g.id as string)) : []
  const reworkSend = sentIds.length
    ? await optionalSelectIn(service, 'job_order_rework_sendings', 'id, job_order_id, rework_reference, rework_seq, sent_qty', 'job_order_id', sentIds)
    : { rows: [], failed: false }
  if (reworkSend.failed) warnings.push('Rework sendings could not be read.')

  // Accepted pieces still available for the next operation: the same function the later-operation JO picker uses.
  const availableByLine = new Map<string, number>()
  const hasIntermediate = sentJos.some(j => j.work_order_operation_id && j.work_order_operation_id !== lastOpId)
  let nextAvailable: any[] = []
  if (hasIntermediate) {
    const { data, error } = await service.rpc('jo_later_op_sources', { p_work_order_id: wo.id, p_exclude_jo_id: null })
    if (error) warnings.push('Ready for Next Process could not be read.')
    else nextAvailable = (data ?? []) as any[]
    for (const s of nextAvailable) availableByLine.set(String(s.grn_line_item_id), round3(num(s.available_qty)))
  }

  const operations: FlowOperation[] = ops.map(op => {
    const isFinal = op.id === lastOpId
    const opJos = jos.filter(j => j.work_order_operation_id === op.id)
    let good = 0, atVendorTotal = 0, pendingQcTotal = 0, reworkPendingTotal = 0, readyTotal = 0
    let anySent = false

    const joViews: FlowJobOrder[] = opJos.map(j => {
      const sent = sentIds.includes(j.id)
      const entry = entries.find(e => e.job_order_id === j.id)
      const sentQty = sent ? round3(entry ? num(entry.qty) : num(j.job_order_qty)) : 0
      const jGrns = grns.filter(g => g.source_id === j.id)
      const linesOf = (g: any) => lines.filter(l => l.grn_id === g.id)
      const grnQty = (g: any) => linesOf(g).reduce((s, l) => s + num(l.received_qty), 0)
      const isRw = (g: any) => clean(g.rework_reference) !== null
      if (sent) anySent = true

      const origReturned = jGrns.filter(g => !isRw(g)).reduce((s, g) => s + grnQty(g), 0)
      const reworkSent = jGrns.reduce((s, g) => s + linesOf(g).reduce((a, l) => a + num(l.rework_sent_qty), 0), 0)
      const rwReturned = jGrns.filter(isRw).reduce((s, g) => s + grnQty(g), 0)
      const atVendor = sent ? round3(Math.max(0, sentQty - origReturned) + Math.max(0, reworkSent - rwReturned)) : 0
      atVendorTotal += atVendor

      const returns: FlowReturn[] = []
      for (const g of jGrns) {
        for (const l of linesOf(g)) {
          const qcRequired = l.qc_required === true
          const received = num(l.received_qty)
          const resolved = !qcRequired || norm(l.inspection_status ?? 'pending') !== 'pending'
          const accepted = qcRequired ? num(l.accepted_qty) : null
          const out = qcRequired ? num(l.accepted_qty) : l.qc_required === false ? received : 0
          const pendingQc = qcRequired ? round3(Math.max(0, received - num(l.accepted_qty) - num(l.rejected_qty))) : 0
          good += out
          pendingQcTotal += pendingQc
          reworkPendingTotal += lineUnsentReworkQty(l)
          let available = 0
          if (isFinal) {
            available = round3(Math.max(0, out - num(l.stock_received_qty)))
            readyTotal += available
          } else {
            available = availableByLine.get(String(l.id)) ?? 0
          }
          returns.push({
            key: String(l.id),
            grn_number: clean(g.grn_number),
            rework_reference: clean(g.rework_reference),
            received_qty: round3(received),
            qc_required: qcRequired,
            qc_resolved: resolved,
            accepted_qty: accepted === null ? null : round3(accepted),
            rework_qty: qcRequired ? round3(num(l.rework_qty)) : null,
            non_reusable_qty: qcRequired ? round3(num(l.non_reusable_qty)) : null,
            pending_qc_qty: pendingQc,
            available_qty: available,
          })
        }
      }

      return {
        id: j.id,
        jo_number: clean(j.jo_number),
        vendor: clean(j.vendor_name),
        status: states.get(j.id)?.list_status ?? clean(j.status) ?? 'Draft',
        is_replacement: Boolean(j.replacement_grn_line_item_id),
        sent,
        sent_qty: sentQty,
        at_vendor_qty: atVendor,
        rework_sendings: reworkSend.rows
          .filter(r => r.job_order_id === j.id)
          .sort((a, b) => num(a.rework_seq) - num(b.rework_seq))
          .map(r => ({ reference: clean(r.rework_reference), qty: round3(num(r.sent_qty)) })),
        returns,
      }
    })

    if (!isFinal) {
      readyTotal = round3(nextAvailable.filter(s => s.source_operation_id === op.id).reduce((s, x) => s + num(x.available_qty), 0))
    }

    good = round3(good)
    atVendorTotal = round3(atVendorTotal)
    pendingQcTotal = round3(pendingQcTotal)
    reworkPendingTotal = round3(reworkPendingTotal)
    readyTotal = round3(readyTotal)

    const resolved = atVendorTotal <= TOL && pendingQcTotal <= TOL && reworkPendingTotal <= TOL
    let state: FlowNodeState
    if (!anySent) state = 'not_sent'
    else if (good >= woQty - TOL && resolved) state = 'complete'
    else if (shortClosed) state = 'short_closed'
    else state = 'in_progress'

    return {
      id: op.id,
      seq_no: num(op.seq_no),
      operation_code: String(op.operation_code ?? ''),
      operation_name: String(op.operation_name ?? ''),
      work_center_code: clean(op.work_center_code),
      std_time_min: num(op.std_time_min),
      setup_time_min: num(op.setup_time_min),
      job_orders: joViews,
      good_output: good,
      at_vendor: atVendorTotal,
      pending_qc: pendingQcTotal,
      rework_pending: reworkPendingTotal,
      ready_qty: readyTotal,
      is_final: isFinal,
      state,
    }
  })

  return { wo_qty: woQty, uom: clean(wo.uom) ?? clean(wo.component_uom), short_closed: shortClosed, operations, warnings }
}
