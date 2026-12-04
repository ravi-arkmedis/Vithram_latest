import type { SupabaseClient } from '@supabase/supabase-js'
import { lineUnsentReworkQty, selectIn } from '@/lib/job-order-list-status'

// Work Order-wide execution summary derived from the real Job Order / GRN / QC records.
// Every unfinished physical piece is counted once, at its current stage:
//   At Vendor -> Pending QC -> Rework Pending -> Ready for Next Process -> (final good output = Qty Completed)
// Read-only: nothing here writes except syncWoDerived (Completed Qty / status of the Work Order itself).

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

export const ACTIVE_WO_STATUSES = ['released', 'in process', 'qc inspection', 'work in progress']

export interface StageRow {
  key: string
  operation: string
  jo_number: string | null
  vendor?: string | null
  sent_date?: string | null
  grn_number?: string | null
  component?: string | null
  next_operation?: string | null
  rework_reference?: string | null
  qty: number
}

export interface ReplacementNeedRow {
  grn_line_item_id: string
  grn_id: string | null
  grn_number: string | null
  source_jo_id: string | null
  source_jo_number: string | null
  component_code: string | null
  component_name: string | null
  uom: string | null
  qty: number
  existing_jo_number: string | null
  closed: boolean
  closed_reason: string | null
}

export interface WoExecution {
  wo_id: string
  /** True when at least one Job Order of this Work Order has actually been sent. */
  applicable: boolean
  execution_started: boolean
  wo_qty: number
  completed_qty: number
  ready_for_stores_qty: number
  /** Final-operation good output rows behind Qty Completed (read-only detail). */
  completed_rows: StageRow[]
  in_process: { at_vendor: number; pending_qc: number; rework_pending: number; ready_next: number; total: number }
  rows: { at_vendor: StageRow[]; pending_qc: StageRow[]; rework_pending: StageRow[]; ready_next: StageRow[] }
  pending_qty: number
  not_started_qty: number
  replacement_required_qty: number
  replacement_needs: ReplacementNeedRow[]
  closed_needs: ReplacementNeedRow[]
  short_closed: boolean
  closed_short_qty: number
  /** Every source needed for a safe Completed decision could be read. */
  reliable: boolean
  complete: boolean
  inconsistent: boolean
  warnings: string[]
}

async function optionalSelectIn(
  service: SupabaseClient,
  table: string,
  columns: string,
  column: string,
  ids: string[],
): Promise<{ rows: any[]; missing: boolean }> {
  try {
    return { rows: await selectIn(service, table, columns, column, ids), missing: false }
  } catch (e: any) {
    if (isMissingMessage(String(e?.message ?? ''))) return { rows: [], missing: true }
    throw e
  }
}

export async function loadWoExecutions(service: SupabaseClient, wos: any[]): Promise<Map<string, WoExecution>> {
  const out = new Map<string, WoExecution>()
  const woIds = wos.map(w => w.id as string)
  if (woIds.length === 0) return out

  const ops = await selectIn(
    service, 'work_order_routing_operations', 'id, work_order_id, seq_no, operation_code, operation_name', 'work_order_id', woIds,
  )
  const jos = await selectIn(
    service, 'job_orders',
    'id, jo_number, work_order_id, work_order_operation_id, vendor_name, sent_date, status, job_order_qty',
    'work_order_id', woIds,
  )
  const sentJos = jos.filter(j => j.sent_date && norm(j.status) !== 'cancelled')
  const sentIds = sentJos.map(j => j.id as string)

  const entries = sentIds.length
    ? await selectIn(service, 'job_order_send_entries', 'id, job_order_id, qty, sent_at', 'job_order_id', sentIds, q => q.eq('status', 'Active'))
    : []
  const grns = sentIds.length
    ? await selectIn(service, 'grn', '*', 'source_id', sentIds, q => q.eq('source_type', 'JO').neq('status', 'Draft'))
    : []
  const lines = grns.length ? await selectIn(service, 'grn_line_items', '*', 'grn_id', grns.map(g => g.id as string)) : []
  const rework = sentIds.length
    ? await optionalSelectIn(service, 'job_order_rework_sendings', 'id, job_order_id, rework_reference, rework_seq, sent_date, sent_qty', 'job_order_id', sentIds)
    : { rows: [], missing: false }

  const needLineIds = lines.filter(l => num(l.non_reusable_qty) > 0).map(l => l.id as string)
  const replJos = needLineIds.length
    ? await optionalSelectIn(service, 'job_orders', 'id, jo_number, status, sent_date, replacement_grn_line_item_id', 'replacement_grn_line_item_id', needLineIds)
    : { rows: [], missing: false }
  const closures = await optionalSelectIn(service, 'wo_replacement_closures', '*', 'work_order_id', woIds)
  const closureByLine = new Map<string, any>(closures.rows.map(c => [c.grn_line_item_id as string, c]))

  const grnById = new Map<string, any>(grns.map(g => [g.id as string, g]))

  for (const wo of wos) {
    const warnings: string[] = []
    let reliable = true
    const woOps = ops
      .filter(o => o.work_order_id === wo.id)
      .sort((a, b) => num(a.seq_no) - num(b.seq_no) || String(a.id).localeCompare(String(b.id)))
    const lastOpId: string | null = woOps.length ? woOps[woOps.length - 1].id : null
    const opLabel = (id: string | null) => {
      const o = woOps.find(x => x.id === id)
      if (!o) return '-'
      return `${num(o.seq_no)}. ${clean(o.operation_name) ?? clean(o.operation_code) ?? 'Operation'}`
    }

    const woJos = sentJos.filter(j => j.work_order_id === wo.id)
    const rows = { at_vendor: [] as StageRow[], pending_qc: [] as StageRow[], rework_pending: [] as StageRow[], ready_next: [] as StageRow[] }
    const needsRaw: ReplacementNeedRow[] = []
    const closedNeeds: ReplacementNeedRow[] = []
    let completed = 0
    let readyForStores = 0
    const completedRows: StageRow[] = []

    for (const j of woJos) {
      const entry = entries.find(e => e.job_order_id === j.id)
      const sentQty = round3(entry ? num(entry.qty) : num(j.job_order_qty))
      const jGrns = grns.filter(g => g.source_id === j.id)
      const isRw = (g: any) => clean(g.rework_reference) !== null
      const linesOf = (g: any) => lines.filter(l => l.grn_id === g.id)
      const grnQty = (g: any) => linesOf(g).reduce((s, l) => s + num(l.received_qty), 0)
      const final = lastOpId !== null && j.work_order_operation_id === lastOpId

      // At Vendor - original sending
      const origReturned = jGrns.filter(g => !isRw(g)).reduce((s, g) => s + grnQty(g), 0)
      const atVendor = round3(Math.max(0, sentQty - origReturned))
      if (atVendor > TOL) {
        rows.at_vendor.push({
          key: `av-${j.id}`,
          operation: opLabel(j.work_order_operation_id),
          jo_number: j.jo_number ?? null,
          vendor: clean(j.vendor_name),
          sent_date: entry?.sent_at ?? j.sent_date ?? null,
          rework_reference: null,
          qty: atVendor,
        })
      }

      // At Vendor - rework sendings (latest sending holds the pieces still out)
      const reworkSent = jGrns.reduce((s, g) => s + linesOf(g).reduce((a, l) => a + num(l.rework_sent_qty), 0), 0)
      const rwReturned = jGrns.filter(isRw).reduce((s, g) => s + grnQty(g), 0)
      let rwOut = round3(Math.max(0, reworkSent - rwReturned))
      const sendings = rework.rows
        .filter(r => r.job_order_id === j.id)
        .sort((a, b) => num(b.rework_seq) - num(a.rework_seq))
      for (const rs of sendings) {
        if (rwOut <= TOL) break
        const q = round3(Math.min(num(rs.sent_qty), rwOut))
        if (q <= TOL) continue
        rwOut = round3(rwOut - q)
        rows.at_vendor.push({
          key: `rw-${rs.id}`,
          operation: opLabel(j.work_order_operation_id),
          jo_number: j.jo_number ?? null,
          vendor: clean(j.vendor_name),
          sent_date: rs.sent_date ?? null,
          rework_reference: rs.rework_reference ?? null,
          qty: q,
        })
      }
      if (rwOut > TOL) {
        rows.at_vendor.push({
          key: `rw-x-${j.id}`,
          operation: opLabel(j.work_order_operation_id),
          jo_number: j.jo_number ?? null,
          vendor: clean(j.vendor_name),
          sent_date: null,
          rework_reference: null,
          qty: rwOut,
        })
      }

      // Receipt lines: Pending QC, Rework Pending, final output, replacement needs
      for (const g of jGrns) {
        for (const l of linesOf(g)) {
          if (l.qc_required === true) {
            const pq = round3(Math.max(0, num(l.received_qty) - num(l.accepted_qty) - num(l.rejected_qty)))
            if (pq > TOL) {
              rows.pending_qc.push({
                key: `qc-${l.id}`, operation: opLabel(j.work_order_operation_id), jo_number: j.jo_number ?? null,
                grn_number: g.grn_number ?? null, qty: pq,
              })
            }
            const rp = lineUnsentReworkQty(l)
            if (rp > TOL) {
              rows.rework_pending.push({
                key: `rp-${l.id}`, operation: opLabel(j.work_order_operation_id), jo_number: j.jo_number ?? null,
                grn_number: g.grn_number ?? null, qty: rp,
              })
            }
          }
          if (final) {
            const outQty = l.qc_required === true ? num(l.accepted_qty) : l.qc_required === false ? num(l.received_qty) : 0
            completed += outQty
            readyForStores += Math.max(0, outQty - num(l.stock_received_qty))
            if (outQty > TOL) {
              completedRows.push({
                key: `fin-${l.id}`,
                operation: opLabel(j.work_order_operation_id),
                jo_number: j.jo_number ?? null,
                grn_number: g.grn_number ?? null,
                component: [clean(l.item_code), clean(l.item_name)].filter(Boolean).join(' - ') || null,
                qty: round3(outQty),
              })
            }
          }
          if (l.qc_required === true && num(l.non_reusable_qty) > 0) {
            const repl = replJos.rows.find(
              r => r.replacement_grn_line_item_id === l.id && norm(r.status) !== 'cancelled',
            )
            const closure = closureByLine.get(l.id)
            const row: ReplacementNeedRow = {
              grn_line_item_id: l.id,
              grn_id: g.id ?? null,
              grn_number: g.grn_number ?? null,
              source_jo_id: j.id,
              source_jo_number: j.jo_number ?? null,
              component_code: clean(l.item_code) ?? clean(g.component_code),
              component_name: clean(l.item_name) ?? clean(g.component_name),
              uom: clean(l.uom) ?? clean(g.uom),
              qty: round3(num(l.non_reusable_qty)),
              existing_jo_number: repl && !repl.sent_date ? repl.jo_number ?? null : null,
              closed: Boolean(closure),
              closed_reason: closure?.reason ?? null,
            }
            if (closure) closedNeeds.push({ ...row, qty: round3(num(closure.qty)) })
            else if (!(repl && repl.sent_date)) needsRaw.push(row)
          }
        }
      }
    }

    // Ready for Next Process: the same function the later-operation JO picker uses, so both always agree.
    const hasIntermediate = woJos.some(j => j.work_order_operation_id && j.work_order_operation_id !== lastOpId)
    if (hasIntermediate) {
      const { data, error } = await service.rpc('jo_later_op_sources', { p_work_order_id: wo.id, p_exclude_jo_id: null })
      if (error) {
        reliable = false
        warnings.push(
          isMissingMessage(error.message) || error.code === 'PGRST202'
            ? 'Ready for Next Process could not be read. Database script 191 has not been run.'
            : `Ready for Next Process could not be read: ${error.message}`,
        )
      } else {
        for (const s of (data ?? []) as any[]) {
          const q = round3(num(s.available_qty))
          if (q <= TOL) continue
          rows.ready_next.push({
            key: `rn-${s.grn_line_item_id}`,
            operation: opLabel(s.source_operation_id),
            jo_number: s.source_jo_number ?? null,
            grn_number: s.grn_number ?? null,
            component: [clean(s.component_code), clean(s.component_name)].filter(Boolean).join(' - ') || null,
            next_operation: opLabel(s.next_operation_id),
            qty: q,
          })
        }
      }
    }

    const shortClosed = wo.short_closed === true
    const woQty = round3(num(wo.work_order_qty))
    const applicable = woJos.length > 0
    const completedQty = applicable ? round3(completed) : round3(num(wo.completed_qty))
    const sum = (r: StageRow[]) => round3(r.reduce((s, x) => s + x.qty, 0))
    const inProc = shortClosed
      ? { at_vendor: 0, pending_qc: 0, rework_pending: 0, ready_next: 0, total: 0 }
      : (() => {
          const a = sum(rows.at_vendor), b = sum(rows.pending_qc), c = sum(rows.rework_pending), d = sum(rows.ready_next)
          return { at_vendor: a, pending_qc: b, rework_pending: c, ready_next: d, total: round3(a + b + c + d) }
        })()
    const needs = shortClosed ? [] : needsRaw
    const replacementRequired = round3(needs.reduce((s, n) => s + n.qty, 0))

    let inconsistent = false
    let pending = 0
    let notStarted = 0
    if (!shortClosed) {
      const raw = round3(woQty - completedQty - inProc.total)
      if (raw < -TOL) {
        inconsistent = true
        warnings.push(
          `Source totals exceed the Work Order Qty (Completed ${completedQty} + In Process ${inProc.total} is more than ${woQty}). Qty Pending is shown as 0; check the linked Job Order, GRN and QC records.`,
        )
      }
      pending = Math.max(0, raw)
      if (replacementRequired > pending + TOL) {
        inconsistent = true
        warnings.push(
          `Replacement Required (${replacementRequired}) is more than Qty Pending (${pending}). Check the linked Job Order, GRN and QC records.`,
        )
      }
      notStarted = Math.max(0, round3(pending - replacementRequired))
    }

    const needsClear = needs.length === 0
    const complete =
      applicable && reliable && !shortClosed && !inconsistent &&
      completedQty >= woQty - TOL && inProc.total <= TOL && needsClear

    out.set(wo.id, {
      wo_id: wo.id,
      applicable,
      execution_started: applicable,
      wo_qty: woQty,
      completed_qty: completedQty,
      ready_for_stores_qty: round3(readyForStores),
      completed_rows: applicable ? completedRows : [],
      in_process: inProc,
      rows: shortClosed ? { at_vendor: [], pending_qc: [], rework_pending: [], ready_next: [] } : rows,
      pending_qty: round3(pending),
      not_started_qty: round3(notStarted),
      replacement_required_qty: replacementRequired,
      replacement_needs: needs,
      closed_needs: closedNeeds,
      short_closed: shortClosed,
      closed_short_qty: shortClosed ? round3(num(wo.closed_short_qty)) : 0,
      reliable,
      complete,
      inconsistent,
      warnings,
    })
  }
  return out
}

export async function loadWoExecution(service: SupabaseClient, wo: any): Promise<WoExecution> {
  const map = await loadWoExecutions(service, [wo])
  return map.get(wo.id)!
}

/**
 * Keeps the stored Work Order in step with the Operations-derived result:
 *  - Completed Qty = final-operation good output (only for a Work Order that has sent Job Orders);
 *  - first actual Release & Send moves Released -> In Process;
 *  - Completed is set automatically only when WO Qty is met and everything else is resolved.
 * A Draft, On Hold, Cancelled, already Completed or Short Closed Work Order never changes status here.
 * Best effort: a failed write never fails the read that triggered it.
 */
export async function syncWoDerived(
  service: SupabaseClient,
  wo: any,
  ex: WoExecution,
): Promise<{ status: string; completed_qty: number }> {
  const status = String(wo.status ?? '')
  const unchanged = { status, completed_qty: num(wo.completed_qty) }
  const s = norm(status)
  if (!ex.applicable || ex.short_closed || s === 'draft' || s === 'cancelled') return unchanged

  const patch: Record<string, any> = {}
  if (Math.abs(ex.completed_qty - num(wo.completed_qty)) > TOL) patch.completed_qty = ex.completed_qty
  let nextStatus = status
  if (ACTIVE_WO_STATUSES.includes(s)) {
    if (ex.complete) nextStatus = 'Completed'
    else if (s === 'released') nextStatus = 'In Process'
  }
  if (nextStatus !== status) patch.status = nextStatus
  if (Object.keys(patch).length === 0) return unchanged

  const { error } = await service.from('work_orders').update(patch).eq('id', wo.id).eq('status', status)
  if (error) return unchanged
  return { status: nextStatus, completed_qty: patch.completed_qty ?? unchanged.completed_qty }
}

export interface ShortCloseCheck {
  allowed: boolean
  /** Why Close Without Replacement is not available (empty when allowed). */
  blockers: string[]
  /** Whether the action should be offered at all (open WO with outstanding needs). */
  visible: boolean
}

export function evaluateShortClose(wo: any, ex: WoExecution): ShortCloseCheck {
  const s = norm(wo.status)
  const open = ACTIVE_WO_STATUSES.includes(s)
  const visible = open && !ex.short_closed && ex.replacement_needs.length > 0
  const blockers: string[] = []
  if (!visible) {
    return { allowed: false, blockers: ['There is no outstanding replacement need on an open Work Order.'], visible: false }
  }
  if (!ex.reliable) blockers.push('The Work Order progress could not be fully read. Try again.')
  if (ex.inconsistent) blockers.push('The Work Order quantities are inconsistent. Resolve the source records first.')
  if (ex.in_process.at_vendor > TOL) blockers.push(`${ex.in_process.at_vendor} is still At Vendor.`)
  if (ex.in_process.pending_qc > TOL) blockers.push(`${ex.in_process.pending_qc} is still Pending QC.`)
  if (ex.in_process.rework_pending > TOL) blockers.push(`${ex.in_process.rework_pending} is still in Rework Pending.`)
  if (ex.in_process.ready_next > TOL) blockers.push(`${ex.in_process.ready_next} is still Ready for Next Process.`)
  const live = ex.replacement_needs.filter(n => n.existing_jo_number)
  if (live.length > 0) {
    blockers.push(`A replacement Job Order (${live.map(n => n.existing_jo_number).join(', ')}) is already in progress.`)
  }
  const shortfall = round3(ex.wo_qty - ex.completed_qty)
  if (shortfall > ex.replacement_required_qty + TOL) {
    blockers.push('Part of the shortfall is ordinary unstarted work, not only replacement.')
  } else if (shortfall < ex.replacement_required_qty - TOL) {
    blockers.push('The replacement need is larger than the shortfall. Resolve the source records first.')
  }
  return { allowed: blockers.length === 0, blockers, visible: true }
}
