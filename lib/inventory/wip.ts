import type { SupabaseClient } from '@supabase/supabase-js'
import { lineUnsentReworkQty, selectIn } from '@/lib/job-order-list-status'
import { normCode } from '@/lib/grn-receipts'

// Read-only physical WIP per Inventory Item, derived on every call from the saved Work Order, actual Job Order
// sendings, Created GRNs and QC results. Nothing is stored or written.
//   At Vendor -> Pending QC -> Rework Pending -> Ready for Next Process
// Every unfinished physical piece is counted once, at its current operation and stage. The stage rules are the
// same ones the Work Order Operations summary uses, so the two screens always agree.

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

export type WipStageKey = 'at_vendor' | 'pending_qc' | 'rework_pending' | 'ready_next'

export interface WipRow {
  key: string
  wo_id: string
  wo_number: string | null
  operation: string
  jo_number: string | null
  vendor?: string | null
  sent_date?: string | null
  rework_reference?: string | null
  grn_number?: string | null
  next_operation?: string | null
  qty: number
}

export interface ItemWip {
  total: number
  stages: Record<WipStageKey, { total: number; rows: WipRow[] }>
}

export const WIP_STAGE_ORDER: WipStageKey[] = ['at_vendor', 'pending_qc', 'rework_pending', 'ready_next']

export function emptyItemWip(): ItemWip {
  return {
    total: 0,
    stages: {
      at_vendor: { total: 0, rows: [] },
      pending_qc: { total: 0, rows: [] },
      rework_pending: { total: 0, rows: [] },
      ready_next: { total: 0, rows: [] },
    },
  }
}

async function fetchAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const out: T[] = []
  const pageSize = 1000
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await build(from, from + pageSize - 1)
    if (error) throw new Error(error.message)
    const rows = data ?? []
    out.push(...rows)
    if (rows.length < pageSize) break
  }
  return out
}

async function optionalSelectIn(
  service: SupabaseClient,
  table: string,
  columns: string,
  column: string,
  ids: string[],
): Promise<any[]> {
  try {
    return await selectIn(service, table, columns, column, ids)
  } catch (e: any) {
    if (isMissingMessage(String(e?.message ?? ''))) return []
    throw e
  }
}

/**
 * WIP for every Inventory Item that has unfinished physical pieces, keyed by Inventory Item id.
 * Throws when any required source cannot be read, so callers report the failure instead of showing zero.
 */
export async function loadWipByItem(service: SupabaseClient): Promise<Map<string, ItemWip>> {
  const result = new Map<string, ItemWip>()

  // Only actual Release & Send counts: a Draft (unsent) Job Order has no sent_date.
  const allJos = await fetchAll<any>((from, to) =>
    service
      .from('job_orders')
      .select('id, jo_number, work_order_id, work_order_operation_id, vendor_name, sent_date, status, job_order_qty, component_code, inventory_item_id')
      .not('sent_date', 'is', null)
      .not('work_order_id', 'is', null)
      .order('id')
      .range(from, to),
  )
  const sentJos = allJos.filter(j => norm(j.status) !== 'cancelled' && norm(j.status) !== 'canceled')
  if (sentJos.length === 0) return result

  const items = await fetchAll<any>((from, to) =>
    service.from('inventory_items').select('id, item_code').order('id').range(from, to),
  )
  const itemIds = new Set<string>(items.map(i => i.id as string))
  const idByCode = new Map<string, string>(items.map(i => [normCode(i.item_code), i.id as string]))
  const itemIdOf = (j: any): string | null => {
    if (j.inventory_item_id && itemIds.has(j.inventory_item_id)) return j.inventory_item_id as string
    return idByCode.get(normCode(j.component_code)) ?? null
  }

  const woIds = Array.from(new Set(sentJos.map(j => j.work_order_id as string)))
  const wos = await selectIn(service, 'work_orders', 'id, wo_number, status, short_closed', 'id', woIds)
  const woById = new Map<string, any>(wos.map(w => [w.id as string, w]))
  const ops = await selectIn(
    service, 'work_order_routing_operations', 'id, work_order_id, seq_no, operation_code, operation_name', 'work_order_id', woIds,
  )

  const jos = sentJos.filter(j => {
    const wo = woById.get(j.work_order_id)
    return wo && wo.short_closed !== true && itemIdOf(j)
  })
  if (jos.length === 0) return result
  const joIds = jos.map(j => j.id as string)

  const entries = await selectIn(
    service, 'job_order_send_entries', 'id, job_order_id, qty, sent_at', 'job_order_id', joIds, q => q.eq('status', 'Active'),
  )
  // Created (non-Draft) receipts only: a Draft GRN changes neither At Vendor nor Pending QC.
  const grns = await selectIn(
    service, 'grn', 'id, grn_number, source_id, rework_reference', 'source_id', joIds,
    q => q.eq('source_type', 'JO').neq('status', 'Draft'),
  )
  const lines = grns.length
    ? await selectIn(
        service, 'grn_line_items',
        'id, grn_id, received_qty, accepted_qty, rejected_qty, rework_qty, rework_sent_qty, qc_required, inspection_status',
        'grn_id', grns.map(g => g.id as string),
      )
    : []
  const rework = await optionalSelectIn(
    service, 'job_order_rework_sendings', 'id, job_order_id, rework_reference, rework_seq, sent_date, sent_qty', 'job_order_id', joIds,
  )

  const opsByWo = new Map<string, any[]>()
  for (const o of ops) {
    const list = opsByWo.get(o.work_order_id) ?? []
    list.push(o)
    opsByWo.set(o.work_order_id, list)
  }
  for (const list of opsByWo.values()) {
    list.sort((a, b) => num(a.seq_no) - num(b.seq_no) || String(a.id).localeCompare(String(b.id)))
  }
  const opLabel = (woId: string, opId: string | null) => {
    const o = (opsByWo.get(woId) ?? []).find(x => x.id === opId)
    if (!o) return '-'
    return `${num(o.seq_no)}. ${clean(o.operation_name) ?? clean(o.operation_code) ?? 'Operation'}`
  }

  const entriesByJo = new Map<string, any[]>()
  for (const e of entries) {
    const list = entriesByJo.get(e.job_order_id) ?? []
    list.push(e)
    entriesByJo.set(e.job_order_id, list)
  }
  const grnsByJo = new Map<string, any[]>()
  for (const g of grns) {
    const list = grnsByJo.get(g.source_id) ?? []
    list.push(g)
    grnsByJo.set(g.source_id, list)
  }
  const linesByGrn = new Map<string, any[]>()
  for (const l of lines) {
    const list = linesByGrn.get(l.grn_id) ?? []
    list.push(l)
    linesByGrn.set(l.grn_id, list)
  }
  const reworkByJo = new Map<string, any[]>()
  for (const r of rework) {
    const list = reworkByJo.get(r.job_order_id) ?? []
    list.push(r)
    reworkByJo.set(r.job_order_id, list)
  }

  const add = (itemId: string, stage: WipStageKey, row: WipRow) => {
    let wip = result.get(itemId)
    if (!wip) {
      wip = emptyItemWip()
      result.set(itemId, wip)
    }
    wip.stages[stage].rows.push(row)
  }

  for (const j of jos) {
    const itemId = itemIdOf(j)!
    const wo = woById.get(j.work_order_id)
    const woId = wo.id as string
    const woNumber = clean(wo.wo_number)
    const operation = opLabel(woId, j.work_order_operation_id)
    const joNumber = clean(j.jo_number)
    const vendor = clean(j.vendor_name)

    const joEntries = entriesByJo.get(j.id) ?? []
    const sentQty = round3(joEntries.length ? joEntries.reduce((s, e) => s + num(e.qty), 0) : num(j.job_order_qty))
    const sentAt =
      joEntries.map(e => String(e.sent_at ?? '')).filter(Boolean).sort()[0] ?? clean(j.sent_date)

    const jGrns = grnsByJo.get(j.id) ?? []
    const isRw = (g: any) => clean(g.rework_reference) !== null
    const linesOf = (g: any) => linesByGrn.get(g.id) ?? []
    const grnQty = (g: any) => linesOf(g).reduce((s, l) => s + num(l.received_qty), 0)

    // At Vendor - original sending. Physically received (Created GRN) pieces leave At Vendor.
    const origReturned = jGrns.filter(g => !isRw(g)).reduce((s, g) => s + grnQty(g), 0)
    const atVendor = round3(Math.max(0, sentQty - origReturned))
    if (atVendor > TOL) {
      add(itemId, 'at_vendor', {
        key: `av-${j.id}`, wo_id: woId, wo_number: woNumber, operation, jo_number: joNumber,
        vendor, sent_date: sentAt, rework_reference: null, qty: atVendor,
      })
    }

    // At Vendor - actual rework sendings (the latest sending holds the pieces still out).
    const reworkSent = jGrns.reduce((s, g) => s + linesOf(g).reduce((a, l) => a + num(l.rework_sent_qty), 0), 0)
    const rwReturned = jGrns.filter(isRw).reduce((s, g) => s + grnQty(g), 0)
    let rwOut = round3(Math.max(0, reworkSent - rwReturned))
    const sendings = (reworkByJo.get(j.id) ?? []).slice().sort((a, b) => num(b.rework_seq) - num(a.rework_seq))
    for (const rs of sendings) {
      if (rwOut <= TOL) break
      const q = round3(Math.min(num(rs.sent_qty), rwOut))
      if (q <= TOL) continue
      rwOut = round3(rwOut - q)
      add(itemId, 'at_vendor', {
        key: `rw-${rs.id}`, wo_id: woId, wo_number: woNumber, operation, jo_number: joNumber,
        vendor, sent_date: clean(rs.sent_date), rework_reference: clean(rs.rework_reference), qty: q,
      })
    }
    if (rwOut > TOL) {
      add(itemId, 'at_vendor', {
        key: `rw-x-${j.id}`, wo_id: woId, wo_number: woNumber, operation, jo_number: joNumber,
        vendor, sent_date: null, rework_reference: null, qty: rwOut,
      })
    }

    // Pending QC (uninspected balance only) and Rework Pending, per exact GRN Item line.
    for (const g of jGrns) {
      for (const l of linesOf(g)) {
        if (l.qc_required !== true) continue
        const pq = round3(Math.max(0, num(l.received_qty) - num(l.accepted_qty) - num(l.rejected_qty)))
        if (pq > TOL) {
          add(itemId, 'pending_qc', {
            key: `qc-${l.id}`, wo_id: woId, wo_number: woNumber, operation, jo_number: joNumber,
            grn_number: clean(g.grn_number), qty: pq,
          })
        }
        const rp = lineUnsentReworkQty(l)
        if (rp > TOL) {
          add(itemId, 'rework_pending', {
            key: `rp-${l.id}`, wo_id: woId, wo_number: woNumber, operation, jo_number: joNumber,
            grn_number: clean(g.grn_number), qty: rp,
          })
        }
      }
    }
  }

  // Ready for Next Process: the same database function the later-operation JO picker and the Work Order
  // Operations summary use, so all three always agree.
  const joById = new Map<string, any>(jos.map(j => [j.id as string, j]))
  const intermediateWoIds: string[] = []
  for (const woId of Array.from(new Set(jos.map(j => j.work_order_id as string)))) {
    const list = opsByWo.get(woId) ?? []
    const lastOpId = list.length ? list[list.length - 1].id : null
    if (jos.some(j => j.work_order_id === woId && j.work_order_operation_id && j.work_order_operation_id !== lastOpId)) {
      intermediateWoIds.push(woId)
    }
  }
  for (let i = 0; i < intermediateWoIds.length; i += 10) {
    const batch = intermediateWoIds.slice(i, i + 10)
    const responses = await Promise.all(
      batch.map(woId => service.rpc('jo_later_op_sources', { p_work_order_id: woId, p_exclude_jo_id: null })),
    )
    responses.forEach((res, idx) => {
      if (res.error) {
        throw new Error(
          isMissingMessage(res.error.message) || res.error.code === 'PGRST202'
            ? 'Ready for Next Process could not be read. Database script 191 has not been run.'
            : `Ready for Next Process could not be read: ${res.error.message}`,
        )
      }
      const woId = batch[idx]
      const wo = woById.get(woId)
      if (!wo || wo.short_closed === true) return
      for (const s of (res.data ?? []) as any[]) {
        const q = round3(num(s.available_qty))
        if (q <= TOL) continue
        const srcJo = joById.get(s.source_jo_id)
        const itemId = srcJo ? itemIdOf(srcJo) : idByCode.get(normCode(s.component_code)) ?? null
        if (!itemId) continue
        add(itemId, 'ready_next', {
          key: `rn-${s.grn_line_item_id}`, wo_id: woId, wo_number: clean(wo.wo_number),
          operation: opLabel(woId, s.source_operation_id), jo_number: clean(s.source_jo_number),
          grn_number: clean(s.grn_number), next_operation: opLabel(woId, s.next_operation_id), qty: q,
        })
      }
    })
  }

  for (const wip of result.values()) {
    let total = 0
    for (const stage of WIP_STAGE_ORDER) {
      const st = wip.stages[stage]
      st.total = round3(st.rows.reduce((s, r) => s + r.qty, 0))
      total += st.total
    }
    wip.total = round3(total)
  }
  return result
}
