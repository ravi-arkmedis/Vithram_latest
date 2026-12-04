import type { SupabaseClient } from '@supabase/supabase-js'
import { normCode } from '@/lib/grn-receipts'
import { lineReadyQty } from '@/lib/grn-stock'
import { selectIn } from '@/lib/job-order-list-status'
import type { GrnStageRecord } from '@/lib/inventory/receipt-stages'

// Read-only Job Order return quantities for the Inventory Pending QC and Ready for Stores panels, derived on
// every call from the saved Job Order, Work Order route, Created GRN Item lines and QC results. Nothing is
// stored or written, and the numbers use the same per-line rules as the WIP Pending QC stage and the saved GRN.

const TOL = 0.0005
const num = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}
const round3 = (n: number) => Math.round(n * 1000) / 1000
const clean = (v: unknown) => {
  const s = String(v ?? '').trim()
  return s === '' ? null : s
}
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase()

export interface JoReceiptStages {
  pendingQc: Map<string, GrnStageRecord[]>
  readyForStores: Map<string, GrnStageRecord[]>
  /** Cleared quantity whose Job Order / Work Order / operation link is unresolved. Never counted as ready. */
  blockedReadyForStores: Map<string, GrnStageRecord[]>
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

function push<T>(map: Map<string, T[]>, key: string, value: T) {
  const list = map.get(key)
  if (list) list.push(value)
  else map.set(key, [value])
}

/**
 * Pending QC and Ready for Stores records of Created Job Order return GRNs (original and /RW), keyed by
 * normalised Item code. Throws when any required source cannot be read so callers report the failure
 * instead of showing a false zero or a partial list.
 */
export async function loadJoReceiptStages(service: SupabaseClient): Promise<JoReceiptStages> {
  const pendingQc = new Map<string, GrnStageRecord[]>()
  const readyForStores = new Map<string, GrnStageRecord[]>()
  const blockedReadyForStores = new Map<string, GrnStageRecord[]>()

  // Created (non-Draft) Job Order receipts only: a Draft GRN contributes nothing.
  const grns = await fetchAll<any>((from, to) =>
    service
      .from('grn')
      .select('id, grn_number, grn_date, status, source_id, supplier_name, rework_reference')
      .eq('source_type', 'JO')
      .neq('status', 'Draft')
      .order('id')
      .range(from, to),
  )
  if (grns.length === 0) return { pendingQc, readyForStores, blockedReadyForStores }

  const grnIds = grns.map(g => g.id as string)
  const lines = await selectIn(
    service,
    'grn_line_items',
    'id, grn_id, item_code, received_qty, accepted_qty, rejected_qty, stock_received_qty, qc_required, inspection_status',
    'grn_id',
    grnIds,
  )
  const linesByGrn = new Map<string, any[]>()
  for (const l of lines) push(linesByGrn, l.grn_id, l)

  // GRNs posted by the old whole-GRN approval already moved into stock; they are not "ready".
  const legacyRows = await selectIn(
    service,
    'stores_transactions',
    'source_id',
    'source_id',
    grnIds,
    q => q.eq('source_type', 'GRN').eq('transaction_type', 'GRN_ACCEPTED'),
  )
  const legacyPosted = new Set<string>(legacyRows.map(r => r.source_id as string))

  const joIds = Array.from(new Set(grns.map(g => g.source_id as string).filter(Boolean)))
  const jos = await selectIn(
    service,
    'job_orders',
    'id, jo_number, work_order_id, work_order_operation_id, vendor_name, sent_date, status',
    'id',
    joIds,
  )
  const joById = new Map<string, any>(jos.map(j => [j.id as string, j]))

  const woIds = Array.from(new Set(jos.map(j => j.work_order_id as string).filter(Boolean)))
  const wos = woIds.length ? await selectIn(service, 'work_orders', 'id, wo_number, short_closed', 'id', woIds) : []
  const woById = new Map<string, any>(wos.map(w => [w.id as string, w]))
  const ops = woIds.length
    ? await selectIn(
        service, 'work_order_routing_operations', 'id, work_order_id, seq_no, operation_code, operation_name', 'work_order_id', woIds,
      )
    : []
  const opsByWo = new Map<string, any[]>()
  for (const o of ops) push(opsByWo, o.work_order_id, o)
  for (const list of opsByWo.values()) {
    list.sort((a, b) => num(a.seq_no) - num(b.seq_no) || String(a.id).localeCompare(String(b.id)))
  }
  const opLabel = (woId: string, opId: string | null) => {
    const o = (opsByWo.get(woId) ?? []).find(x => x.id === opId)
    if (!o) return '-'
    return `${num(o.seq_no)}. ${clean(o.operation_name) ?? clean(o.operation_code) ?? 'Operation'}`
  }

  for (const g of grns) {
    const jo = joById.get(g.source_id)
    const wo = jo?.work_order_id ? woById.get(jo.work_order_id) : undefined

    if (jo) {
      const joStatus = norm(jo.status)
      if (joStatus === 'cancelled' || joStatus === 'canceled') continue
    }

    // The receipt cannot be tied to a Job Order / Work Order at all: show its cleared quantity as blocked
    // (needs resolution) instead of letting it silently disappear. It is never counted as ready.
    if (!jo || !wo) {
      if (legacyPosted.has(g.id)) continue
      for (const l of linesByGrn.get(g.id) ?? []) {
        const key = normCode(l.item_code)
        if (!key) continue
        const ready = round3(lineReadyQty(l))
        if (ready <= TOL) continue
        push(blockedReadyForStores, key, {
          grn_id: g.id,
          grn_number: g.grn_number,
          grn_date: g.grn_date ?? null,
          grn_status: g.status,
          po_id: null,
          po_number: null,
          supplier_name: clean(g.supplier_name) ?? clean(jo?.vendor_name),
          received_qty: round3(num(l.received_qty)),
          accepted_qty: round3(num(l.accepted_qty)),
          rejected_qty: round3(num(l.rejected_qty)),
          stock_received_qty: round3(num(l.stock_received_qty)),
          qc_required: l.qc_required ?? null,
          inspection_status: l.inspection_status ?? null,
          stage_qty: ready,
          source_type: 'JO',
          wo_id: null,
          wo_number: null,
          jo_id: jo?.id ?? null,
          jo_number: clean(jo?.jo_number),
          operation: null,
          rework_reference: clean(g.rework_reference),
          blocked_reason: jo
            ? 'Work Order for this Job Order could not be found.'
            : 'Job Order for this receipt could not be found.',
        })
      }
      continue
    }

    const woId = wo.id as string
    const route = opsByWo.get(woId) ?? []
    const isFinalOperation =
      !!jo.work_order_operation_id &&
      route.length > 0 &&
      route[route.length - 1].id === jo.work_order_operation_id
    const operationResolved =
      !!jo.work_order_operation_id && route.some(o => o.id === jo.work_order_operation_id)

    for (const l of linesByGrn.get(g.id) ?? []) {
      const key = normCode(l.item_code)
      if (!key) continue
      const base: Omit<GrnStageRecord, 'stage_qty'> = {
        grn_id: g.id,
        grn_number: g.grn_number,
        grn_date: g.grn_date ?? null,
        grn_status: g.status,
        po_id: null,
        po_number: null,
        supplier_name: clean(g.supplier_name) ?? clean(jo.vendor_name),
        received_qty: round3(num(l.received_qty)),
        accepted_qty: round3(num(l.accepted_qty)),
        rejected_qty: round3(num(l.rejected_qty)),
        stock_received_qty: round3(num(l.stock_received_qty)),
        qc_required: l.qc_required ?? null,
        inspection_status: l.inspection_status ?? null,
        source_type: 'JO',
        wo_id: woId,
        wo_number: clean(wo.wo_number),
        jo_id: jo.id,
        jo_number: clean(jo.jo_number),
        operation: opLabel(woId, jo.work_order_operation_id ?? null),
        rework_reference: clean(g.rework_reference),
      }

      // Pending QC: Received - saved Accepted - saved Rejected for this exact line. Same basis and same
      // source filters as the WIP Pending QC stage, so the two always agree.
      if (l.qc_required === true && wo.short_closed !== true && jo.sent_date) {
        const qty = round3(num(l.received_qty) - num(l.accepted_qty) - num(l.rejected_qty))
        if (qty > TOL) push(pendingQc, key, { ...base, stage_qty: qty })
      }

      // Ready for Stores: final-operation output only; QC-cleared Accepted Qty (or Received Qty when no QC is
      // required) less what Receive into Stock already posted from this line.
      if (isFinalOperation && !legacyPosted.has(g.id)) {
        const ready = round3(lineReadyQty(l))
        if (ready > TOL) push(readyForStores, key, { ...base, stage_qty: ready })
      }

      // Operation link unresolved (missing or not on this Work Order's route): cleared quantity is blocked, not
      // ready. A resolved non-final operation is simply not Stores output and is left out as before.
      if (!operationResolved && !legacyPosted.has(g.id)) {
        const ready = round3(lineReadyQty(l))
        if (ready > TOL) {
          push(blockedReadyForStores, key, {
            ...base,
            stage_qty: ready,
            blocked_reason: 'Job Order operation is not linked to this Work Order route. Resolve the link before Stores can receive it.',
          })
        }
      }
    }
  }

  return { pendingQc, readyForStores, blockedReadyForStores }
}
