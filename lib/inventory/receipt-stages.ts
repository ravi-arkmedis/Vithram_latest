import type { SupabaseClient } from '@supabase/supabase-js'
import { collectPoItems, normCode } from '@/lib/grn-receipts'
import { lineReadyQty } from '@/lib/grn-stock'
import { buildDeliveryItems, deliveryStatusOf, type DeliveryStatus } from '@/lib/po-delivery'
import { loadJoReceiptStages } from '@/lib/inventory/jo-receipts'

// Read-only receipt-stage quantities per Item, derived from the saved PO / GRN / QC records on
// every call. Nothing is stored, so the numbers always match the saved position.

export interface OnOrderRecord {
  po_id: string
  po_number: string
  po_status: string
  supplier_name: string | null
  uom: string
  ordered_qty: number
  received_qty: number
  remaining_qty: number
  /** Item-level delivery date saved on the PO line; null when the line has none. */
  expected_delivery_date: string | null
  /** Same PO Delivery Status the PO list / details show. */
  delivery_status: DeliveryStatus
}

export interface GrnStageRecord {
  grn_id: string
  grn_line_item_id?: string | null
  grn_number: string
  grn_date: string | null
  grn_status: string
  po_id: string | null
  po_number: string | null
  supplier_name: string | null
  received_qty: number
  accepted_qty: number
  rejected_qty: number
  stock_received_qty: number
  qc_required: boolean | null
  inspection_status: string | null
  stage_qty: number
  /** Present only on Job Order return rows; PO rows leave these unset. */
  source_type?: 'PO' | 'JO'
  wo_id?: string | null
  wo_number?: string | null
  jo_id?: string | null
  jo_number?: string | null
  operation?: string | null
  /** Set when the return is from a /RW rework sending; null for the original sending. */
  rework_reference?: string | null
  /** Set only on rows that cannot be actioned because the saved route/operation link is unresolved. */
  blocked_reason?: string | null
}

export interface StageData {
  onOrder: Map<string, OnOrderRecord[]>
  pendingQc: Map<string, GrnStageRecord[]>
  readyForStores: Map<string, GrnStageRecord[]>
  /** Route-identity-blocked JO returns: shown as needs-resolution, never counted in Ready for Stores. */
  blockedReadyForStores: Map<string, GrnStageRecord[]>
  /** Set when Job Order returns could not be read; Pending QC / Ready for Stores are then incomplete. */
  joError: string | null
}

const num = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}
const round3 = (n: number) => Math.round(n * 1000) / 1000

/** Statuses of a PO whose open deliveries count as On Order. Draft, cancelled and held POs do not. */
export const ON_ORDER_PO_STATUSES = ['Released', 'Partially Received']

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

export async function loadStageData(service: SupabaseClient): Promise<StageData> {
  const onOrder = new Map<string, OnOrderRecord[]>()
  const pendingQc = new Map<string, GrnStageRecord[]>()
  const readyForStores = new Map<string, GrnStageRecord[]>()

  const pos = await fetchAll<any>((from, to) =>
    service
      .from('purchase_orders')
      .select('id, po_number, status, supplier_name, component_code, component_name, uom, po_qty, line_items')
      .in('status', ON_ORDER_PO_STATUSES)
      .order('id')
      .range(from, to),
  )

  // Created (non-Draft) receipts against POs. Draft GRNs never reduce On Order or enter a stage.
  const grns = await fetchAll<any>((from, to) =>
    service
      .from('grn')
      .select('id, grn_number, grn_date, status, source_id, source_reference_no, supplier_name, component_code, received_qty')
      .eq('source_type', 'PO')
      .neq('status', 'Draft')
      .order('id')
      .range(from, to),
  )

  const linesByGrn = new Map<string, any[]>()
  const grnIds = grns.map(g => g.id as string)
  for (let i = 0; i < grnIds.length; i += 100) {
    const chunk = grnIds.slice(i, i + 100)
    const lines = await fetchAll<any>((from, to) =>
      service
        .from('grn_line_items')
        .select('id, grn_id, item_code, received_qty, accepted_qty, rejected_qty, stock_received_qty, qc_required, inspection_status')
        .in('grn_id', chunk)
        .order('id')
        .range(from, to),
    )
    for (const l of lines) push(linesByGrn, l.grn_id, l)
  }

  // GRNs posted by the old whole-GRN approval already moved into stock; they are not "ready".
  const legacyPosted = new Set<string>()
  for (let i = 0; i < grnIds.length; i += 100) {
    const chunk = grnIds.slice(i, i + 100)
    const rows = await fetchAll<any>((from, to) =>
      service
        .from('stores_transactions')
        .select('source_id')
        .eq('source_type', 'GRN')
        .eq('transaction_type', 'GRN_ACCEPTED')
        .in('source_id', chunk)
        .order('id')
        .range(from, to),
    )
    for (const r of rows) legacyPosted.add(r.source_id)
  }

  const poById = new Map<string, any>(pos.map(p => [p.id as string, p]))
  const poNumberById = new Map<string, string>()

  // ── Received per PO and Item (same basis as the GRN screen) ────────────────
  const receivedByPo = new Map<string, Record<string, number>>()
  for (const g of grns) {
    const poId = g.source_id as string
    const received = receivedByPo.get(poId) ?? {}
    const lines = linesByGrn.get(g.id)
    if (lines && lines.length > 0) {
      for (const l of lines) {
        const key = normCode(l.item_code)
        if (key) received[key] = (received[key] ?? 0) + num(l.received_qty)
      }
    } else {
      const key = normCode(g.component_code)
      if (key) received[key] = (received[key] ?? 0) + num(g.received_qty)
    }
    receivedByPo.set(poId, received)
    if (g.source_reference_no) poNumberById.set(poId, g.source_reference_no)
  }

  // ── On Order: Remaining to Receive on current released PO lines ────────────
  for (const po of pos) {
    const received = receivedByPo.get(po.id) ?? {}
    const deliveryStatus = deliveryStatusOf(buildDeliveryItems(po, received))
    const lineDates = new Map<string, string>()
    for (const l of Array.isArray(po.line_items) ? po.line_items : []) {
      const key = normCode(String(l?.item_code ?? '').trim() || String(l?.item_description ?? '').trim())
      const date = String(l?.delivery_date ?? '').trim().slice(0, 10)
      if (!key || !date) continue
      const current = lineDates.get(key)
      if (!current || date < current) lineDates.set(key, date)
    }
    for (const item of collectPoItems(po)) {
      const got = received[item.key] ?? 0
      const remaining = round3(Math.max(0, item.po_qty - got))
      if (remaining <= 0) continue
      push(onOrder, item.key, {
        expected_delivery_date: lineDates.get(item.key) ?? null,
        delivery_status: deliveryStatus,
        po_id: po.id,
        po_number: po.po_number,
        po_status: po.status,
        supplier_name: po.supplier_name ?? null,
        uom: item.uom || po.uom || '',
        ordered_qty: round3(item.po_qty),
        received_qty: round3(got),
        remaining_qty: remaining,
      })
    }
  }

  // ── Pending QC and Ready for Stores: from receipt lines ────────────────────
  for (const g of grns) {
    if (legacyPosted.has(g.id)) continue
    const lines = linesByGrn.get(g.id) ?? []
    const poId = (g.source_id as string) ?? null
    const poNumber = poById.get(poId ?? '')?.po_number ?? poNumberById.get(poId ?? '') ?? g.source_reference_no ?? null
    for (const l of lines) {
      const key = normCode(l.item_code)
      if (!key) continue
      const base: Omit<GrnStageRecord, 'stage_qty'> = {
        grn_id: g.id,
        grn_line_item_id: l.id,
        grn_number: g.grn_number,
        grn_date: g.grn_date ?? null,
        grn_status: g.status,
        po_id: poId,
        po_number: poNumber,
        supplier_name: g.supplier_name ?? poById.get(poId ?? '')?.supplier_name ?? null,
        received_qty: round3(num(l.received_qty)),
        accepted_qty: round3(num(l.accepted_qty)),
        rejected_qty: round3(num(l.rejected_qty)),
        stock_received_qty: round3(num(l.stock_received_qty)),
        qc_required: l.qc_required ?? null,
        inspection_status: l.inspection_status ?? null,
      }

      // Pending QC = Received - Accepted - Rejected, per line. Counts from the moment the line is
      // created (no inspection record needed) and only the uninspected balance after partial QC.
      if (l.qc_required === true) {
        const qty = round3(num(l.received_qty) - num(l.accepted_qty) - num(l.rejected_qty))
        if (qty > 0) push(pendingQc, key, { ...base, stage_qty: qty })
      }

      const ready = round3(lineReadyQty(l))
      if (ready > 0) push(readyForStores, key, { ...base, stage_qty: ready })
    }
  }

  // Job Order returns join the same Item-keyed lists (no separate PO/JO groups). On Order stays PO-only. A failed
  // read is reported through joError so Pending QC / Ready for Stores are never shown as a false zero.
  let joError: string | null = null
  const blockedReadyForStores = new Map<string, GrnStageRecord[]>()
  try {
    const jo = await loadJoReceiptStages(service)
    for (const [key, list] of jo.pendingQc) for (const r of list) push(pendingQc, key, r)
    for (const [key, list] of jo.readyForStores) for (const r of list) push(readyForStores, key, r)
    for (const [key, list] of jo.blockedReadyForStores) for (const r of list) push(blockedReadyForStores, key, r)
  } catch (e: any) {
    joError = e?.message ?? 'Job Order returns could not be read.'
  }

  return { onOrder, pendingQc, readyForStores, blockedReadyForStores, joError }
}

export interface ItemStageTotals {
  on_order_qty: number
  pending_qc_qty: number
  ready_for_stores_qty: number
}

export function stageTotalsForItem(data: StageData, itemCode: string): ItemStageTotals {
  const key = normCode(itemCode)
  const sum = (list: { stage_qty?: number; remaining_qty?: number }[] | undefined, f: 'stage_qty' | 'remaining_qty') =>
    round3((list ?? []).reduce((s, r) => s + num((r as any)[f]), 0))
  return {
    on_order_qty: sum(data.onOrder.get(key), 'remaining_qty'),
    pending_qc_qty: sum(data.pendingQc.get(key), 'stage_qty'),
    ready_for_stores_qty: sum(data.readyForStores.get(key), 'stage_qty'),
  }
}
