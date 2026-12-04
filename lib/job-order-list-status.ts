import type { SupabaseClient } from '@supabase/supabase-js'

export type JoListStatus = 'Draft' | 'In Progress' | 'Completed' | 'Cancelled'

export interface JoListState {
  list_status: JoListStatus
  /** Warning within In Progress: Expected Return Date has passed and some dispatched quantity is still due back. */
  is_overdue: boolean
  /**
   * Component quantity still physically with the vendor (component UOM): sent quantity not yet returned through
   * JO-linked GRNs, plus rework pieces dispatched and not yet returned. 0 for Draft / Cancelled / fully returned.
   * Null only when it cannot be calculated from the return records.
   */
  pending_return_qty: number | null
  /**
   * QC-classified rework quantity not yet re-sent under an RW reference (component UOM). Read-only indicator,
   * never a status. 0 for Draft / Cancelled; null only when it cannot be calculated.
   */
  rework_pending_qty: number | null
}

const num = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}
const round3 = (n: number) => Number(n.toFixed(3))

/** QC-classified rework on one receipt line that has not been re-sent yet. Shared by the list and the JO summary. */
export function lineUnsentReworkQty(l: Record<string, any>): number {
  if (l.qc_required !== true) return 0
  if (String(l.inspection_status ?? 'Pending') === 'Pending') return 0
  return Math.max(0, round3(num(l.rework_qty) - num(l.rework_sent_qty)))
}
const clean = (v: unknown) => {
  const s = String(v ?? '').trim()
  return s === '' ? null : s
}
const isBool = (v: unknown): v is boolean => typeof v === 'boolean'

const CHUNK = 100
export async function selectIn(
  service: SupabaseClient,
  table: string,
  columns: string,
  column: string,
  ids: string[],
  extra?: (q: any) => any,
): Promise<any[]> {
  const out: any[] = []
  for (let i = 0; i < ids.length; i += CHUNK) {
    let q: any = service.from(table).select(columns).in(column, ids.slice(i, i + CHUNK))
    if (extra) q = extra(q)
    const { data, error } = await q
    if (error) throw new Error(error.message)
    out.push(...(data ?? []))
  }
  return out
}

/** Stored status only: used for Draft / Cancelled and as the fallback when return records cannot be read. */
function baseState(jo: Record<string, any>, hasActiveSend: boolean): { cancelled: boolean; sent: boolean } {
  const stored = String(jo.status ?? '').trim().toLowerCase()
  const cancelled = stored === 'cancelled' || stored === 'canceled'
  const sent =
    !cancelled && (Boolean(jo.sent_date) || hasActiveSend || ['released', 'in progress', 'completed'].includes(stored))
  return { cancelled, sent }
}

/**
 * Derives the list status of each Job Order from its saved records. Read-only: nothing is written.
 *   Cancelled   stored status Cancelled.
 *   Draft       not cancelled and never sent through Release & Send.
 *   Completed   sent, the full sent quantity returned through JO-linked GRNs, every returned line has its QC
 *               outcome recorded (nothing pending), and no rework is still open under the JO.
 *   In Progress every other sent JO.
 * Overdue is a flag on In Progress: Expected Return Date has passed and the sent quantity is not fully returned.
 */
export async function deriveJoListStates(
  service: SupabaseClient,
  jos: Record<string, any>[],
  today: string,
): Promise<Map<string, JoListState>> {
  const result = new Map<string, JoListState>()
  const joIds = jos.map((j) => j.id as string)
  if (joIds.length === 0) return result

  const entries = await selectIn(
    service, 'job_order_send_entries', 'id, job_order_id, qty', 'job_order_id', joIds, (q) => q.eq('status', 'Active'),
  )
  const entryByJo = new Map<string, any>(entries.map((e) => [e.job_order_id, e]))

  const grns = await selectIn(
    service, 'grn', '*', 'source_id', joIds, (q) => q.eq('source_type', 'JO').neq('status', 'Draft'),
  )
  const grnIds = grns.map((g) => g.id as string)
  const lines = grnIds.length
    ? await selectIn(
        service,
        'grn_line_items',
        'id, grn_id, received_qty, qc_required, inspection_status, accepted_qty, rejected_qty, rework_qty, rework_sent_qty',
        'grn_id',
        grnIds,
      )
    : []
  const linesByGrn = new Map<string, any[]>()
  for (const l of lines) {
    const arr = linesByGrn.get(l.grn_id) ?? []
    arr.push(l)
    linesByGrn.set(l.grn_id, arr)
  }
  const grnsByJo = new Map<string, any[]>()
  for (const g of grns) {
    const arr = grnsByJo.get(g.source_id) ?? []
    arr.push(g)
    grnsByJo.set(g.source_id, arr)
  }

  const grnQty = (g: any) => {
    const ls = linesByGrn.get(g.id)
    return ls && ls.length > 0 ? ls.reduce((s, l) => s + num(l.received_qty), 0) : num(g.received_qty)
  }

  for (const jo of jos) {
    const entry = entryByJo.get(jo.id)
    const { cancelled, sent } = baseState(jo, Boolean(entry))
    if (cancelled) {
      result.set(jo.id, { list_status: 'Cancelled', is_overdue: false, pending_return_qty: 0, rework_pending_qty: 0 })
      continue
    }
    if (!sent) {
      result.set(jo.id, { list_status: 'Draft', is_overdue: false, pending_return_qty: 0, rework_pending_qty: 0 })
      continue
    }

    const sentQty = entry ? num(entry.qty) : num(jo.job_order_qty)
    const joGrns = grnsByJo.get(jo.id) ?? []

    // Same matching as the GRN screen: the sending's own receipts, plus older receipts with no sending/RW reference.
    const original = joGrns.filter(
      (g) => !clean(g.rework_reference) && (!g.source_sending_id || (entry && g.source_sending_id === entry.id)),
    )
    const reworkReturns = joGrns.filter((g) => clean(g.rework_reference))

    const returned = round3(original.reduce((s, g) => s + grnQty(g), 0))
    const due = Math.max(0, round3(sentQty - returned))

    let qcResolved = true
    let reworkClassified = 0
    let reworkDispatched = 0
    let reworkUnsent = 0
    for (const g of joGrns) {
      const ls = linesByGrn.get(g.id) ?? []
      // A receipt without Item lines cannot show its QC outcome, so it is not treated as resolved.
      if (ls.length === 0) qcResolved = false
      for (const l of ls) {
        reworkDispatched += num(l.rework_sent_qty)
        reworkUnsent += lineUnsentReworkQty(l)
        if (!isBool(l.qc_required)) {
          qcResolved = false
        } else if (l.qc_required) {
          const pending = round3(num(l.received_qty) - num(l.accepted_qty) - num(l.rejected_qty))
          if (String(l.inspection_status ?? 'Pending') === 'Pending' || pending > 0) qcResolved = false
          reworkClassified += num(l.rework_qty)
        }
      }
    }
    const reworkReturned = round3(reworkReturns.reduce((s, g) => s + grnQty(g), 0))
    const openRework = round3(reworkClassified - reworkReturned) > 0

    // Physical custody only: original quantity not yet returned, plus rework pieces dispatched and not yet returned.
    // QC acceptance / rejection never counts as a return. Original returns already include the pieces later sent
    // for rework, so they are not counted twice.
    const pendingRework = Math.max(0, round3(reworkDispatched - reworkReturned))
    const pending = round3(due + pendingRework)

    const expected = clean(jo.expected_return_date)?.slice(0, 10) ?? null
    const isOverdue = Boolean(expected) && expected! < today && pending > 0

    const completed = sentQty > 0 && due <= 0 && qcResolved && !openRework
    result.set(jo.id, {
      list_status: completed ? 'Completed' : 'In Progress',
      is_overdue: !completed && isOverdue,
      pending_return_qty: pending,
      rework_pending_qty: round3(reworkUnsent),
    })
  }
  return result
}

/** Fallback when return records cannot be read: Draft / Cancelled / In Progress from the stored record only. */
export function basicJoListStates(jos: Record<string, any>[]): Map<string, JoListState> {
  const result = new Map<string, JoListState>()
  for (const jo of jos) {
    const { cancelled, sent } = baseState(jo, false)
    result.set(jo.id, {
      list_status: cancelled ? 'Cancelled' : sent ? 'In Progress' : 'Draft',
      is_overdue: false,
      pending_return_qty: cancelled || !sent ? 0 : null,
      rework_pending_qty: cancelled || !sent ? 0 : null,
    })
  }
  return result
}
