import type { SupabaseClient } from '@supabase/supabase-js'
import { basicJoListStates, deriveJoListStates, selectIn } from '@/lib/job-order-list-status'
import { todayInIst } from '@/lib/work-order-header'

type Service = SupabaseClient<any, any, any>

const num = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}
const round3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000
const isBool = (v: unknown): v is boolean => typeof v === 'boolean'

export type JoExecutionQuantities = {
  uom: string | null
  /** false for a verified unsent Draft: no execution quantities exist yet. */
  applicable: boolean
  route_kind: 'intermediate' | 'final' | null
  at_vendor: number | null
  pending_qc: number | null
  rework_pending: number | null
  non_reusable: number | null
  /** Ready for Next Process (intermediate) or Ready for Stores (final). */
  ready_qty: number | null
  ready_label: string
  /** Sent to Next Process Qty (intermediate) or Received into Stock Qty (final). */
  moved_qty: number | null
  moved_label: string
  warnings: string[]
}

/** Read-only: every figure comes from saved JO, GRN, QC, sending and stock records. Nothing is written. */
export async function loadJoExecutionQuantities(service: Service, joId: string): Promise<JoExecutionQuantities | null> {
  const { data: jo } = await service.from('job_orders').select('*').eq('id', joId).maybeSingle()
  if (!jo) return null

  const warnings: string[] = []
  const result: JoExecutionQuantities = {
    uom: (jo.uom ?? null) as string | null,
    applicable: true,
    route_kind: null,
    at_vendor: null,
    pending_qc: null,
    rework_pending: null,
    non_reusable: null,
    ready_qty: null,
    ready_label: 'Ready for Next Process',
    moved_qty: null,
    moved_label: 'Sent to Next Process Qty',
    warnings,
  }

  // 1. List state: At Vendor and Rework Pending use exactly the JO list's derivation.
  let state: { list_status: string; pending_return_qty: number | null; rework_pending_qty: number | null } | undefined
  try {
    state = (await deriveJoListStates(service, [jo], todayInIst())).get(jo.id)
  } catch (e: any) {
    state = basicJoListStates([jo]).get(jo.id)
    warnings.push(`Return records could not be read (${e?.message ?? 'unknown error'}), so some quantities are unavailable.`)
  }

  if (state?.list_status === 'Draft') {
    return {
      ...result,
      applicable: false,
      at_vendor: 0,
      pending_qc: 0,
      rework_pending: 0,
      non_reusable: 0,
      ready_qty: 0,
      moved_qty: 0,
    }
  }

  result.at_vendor = state?.pending_return_qty ?? null
  result.rework_pending = state?.rework_pending_qty ?? null

  // 2. Route position from the saved Work Order route.
  let nextOpId: string | null = null
  let routeResolved = false
  if (jo.work_order_id && jo.work_order_operation_id) {
    const { data: ops } = await service
      .from('work_order_routing_operations')
      .select('id, seq_no')
      .eq('work_order_id', jo.work_order_id)
    const list = (ops ?? []) as { id: string; seq_no: number }[]
    const current = list.find((o) => o.id === jo.work_order_operation_id)
    if (current) {
      routeResolved = true
      const next = list
        .filter((o) => num(o.seq_no) > num(current.seq_no))
        .sort((a, b) => num(a.seq_no) - num(b.seq_no) || String(a.id).localeCompare(String(b.id)))[0]
      nextOpId = next?.id ?? null
    }
  }
  if (!routeResolved) {
    warnings.push('The Work Order operation of this Job Order could not be resolved, so the next-step quantities are unavailable.')
  } else {
    result.route_kind = nextOpId ? 'intermediate' : 'final'
    if (!nextOpId) {
      result.ready_label = 'Ready for Stores'
      result.moved_label = 'Received into Stock Qty'
    }
  }

  // 3. This JO's receipts (original and RW returns), created GRNs only.
  let grns: any[] = []
  let lines: any[] = []
  try {
    const { data: grnRows, error } = await service
      .from('grn')
      .select('id, created_at, status, rework_reference')
      .eq('source_type', 'JO')
      .eq('source_id', jo.id)
      .neq('status', 'Draft')
    if (error) throw new Error(error.message)
    grns = grnRows ?? []
    const ids = grns.map((g) => g.id as string)
    lines = ids.length
      ? await selectIn(
          service,
          'grn_line_items',
          'id, grn_id, created_at, received_qty, qc_required, inspection_status, accepted_qty, rejected_qty, rework_qty, non_reusable_qty, stock_received_qty',
          'grn_id',
          ids,
        )
      : []
  } catch (e: any) {
    warnings.push(`Receipt records could not be read (${e?.message ?? 'unknown error'}), so receipt-based quantities are unavailable.`)
    return result
  }

  if (grns.length === 0) {
    result.pending_qc = 0
    result.non_reusable = 0
    result.ready_qty = routeResolved ? 0 : null
    result.moved_qty = routeResolved ? 0 : null
    return result
  }

  const linesByGrn = new Map<string, any[]>()
  for (const l of lines) {
    const arr = linesByGrn.get(l.grn_id) ?? []
    arr.push(l)
    linesByGrn.set(l.grn_id, arr)
  }
  const grnWithoutLines = grns.some((g) => (linesByGrn.get(g.id) ?? []).length === 0)
  const qcUnknown = lines.some((l) => !isBool(l.qc_required))
  if (grnWithoutLines) warnings.push('A receipt has no Item lines, so its QC outcome cannot be read. Receipt-based quantities are unavailable.')
  if (qcUnknown) warnings.push('A receipt line has no QC Required flag, so its QC outcome cannot be read. Receipt-based quantities are unavailable.')
  if (grnWithoutLines || qcUnknown) return result

  // Cleared output of a line: accepted for QC lines, received for no-QC lines.
  const outQty = (l: any) => (l.qc_required === true ? num(l.accepted_qty) : num(l.received_qty))

  result.pending_qc = round3(
    lines
      .filter((l) => l.qc_required === true)
      .reduce((s, l) => s + Math.max(0, num(l.received_qty) - num(l.accepted_qty) - num(l.rejected_qty)), 0),
  )
  result.non_reusable = round3(lines.reduce((s, l) => s + num(l.non_reusable_qty), 0))

  if (!routeResolved) return result

  // 4a. Final operation: eligible output less successful stock postings.
  if (!nextOpId) {
    const posted = lines.reduce((s, l) => s + num(l.stock_received_qty), 0)
    result.moved_qty = round3(posted)
    result.ready_qty = round3(lines.reduce((s, l) => s + Math.max(0, outQty(l) - num(l.stock_received_qty)), 0))
    return result
  }

  // 4b. Intermediate operation: actual next-operation sendings are drawn first-in-first-out from the receipts of
  // this operation (same rule as the GRN amendment lock); only this JO's lines are counted here.
  try {
    const { data: peerJos, error: peerErr } = await service
      .from('job_orders')
      .select('id')
      .eq('work_order_id', jo.work_order_id)
      .eq('work_order_operation_id', jo.work_order_operation_id)
    if (peerErr) throw new Error(peerErr.message)
    const { data: nextJos, error: nextErr } = await service
      .from('job_orders')
      .select('id')
      .eq('work_order_id', jo.work_order_id)
      .eq('work_order_operation_id', nextOpId)
    if (nextErr) throw new Error(nextErr.message)

    const nextIds = (nextJos ?? []).map((j: any) => j.id as string)
    const nextEntries = nextIds.length
      ? await selectIn(service, 'job_order_send_entries', 'job_order_id, qty', 'job_order_id', nextIds, (q) => q.eq('status', 'Active'))
      : []
    const sentOnward = nextEntries.reduce((s, e) => s + num(e.qty), 0)

    const peerIds = (peerJos ?? []).map((j: any) => j.id as string)
    const peerGrns = peerIds.length
      ? await selectIn(service, 'grn', 'id, created_at', 'source_id', peerIds, (q) => q.eq('source_type', 'JO').neq('status', 'Draft'))
      : []
    const peerGrnIds = peerGrns.map((g) => g.id as string)
    const peerLines = peerGrnIds.length
      ? await selectIn(
          service,
          'grn_line_items',
          'id, grn_id, created_at, received_qty, qc_required, accepted_qty',
          'grn_id',
          peerGrnIds,
        )
      : []
    const grnCreated = new Map<string, string>(peerGrns.map((g) => [g.id as string, String(g.created_at ?? '')]))
    const ordered = peerLines
      .map((l) => ({ ...l, grn_created: grnCreated.get(l.grn_id) ?? '' }))
      .sort(
        (a, b) =>
          a.grn_created.localeCompare(b.grn_created) ||
          String(a.grn_id).localeCompare(String(b.grn_id)) ||
          String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')) ||
          String(a.id).localeCompare(String(b.id)),
      )

    const mine = new Set(lines.map((l) => l.id as string))
    let before = 0
    let movedOnward = 0
    for (const l of ordered) {
      const out = l.qc_required === true ? num(l.accepted_qty) : l.qc_required === false ? num(l.received_qty) : 0
      const used = Math.min(out, Math.max(0, sentOnward - before))
      if (mine.has(l.id)) movedOnward += used
      before += out
    }
    const totalOut = lines.reduce((s, l) => s + outQty(l), 0)
    result.moved_qty = round3(movedOnward)
    result.ready_qty = round3(Math.max(0, totalOut - movedOnward))
  } catch (e: any) {
    warnings.push(`Next-operation sendings could not be read (${e?.message ?? 'unknown error'}), so the next-step quantities are unavailable.`)
  }
  return result
}
