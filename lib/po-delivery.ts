import type { SupabaseClient } from '@supabase/supabase-js'
import { collectPoItems, normCode } from '@/lib/grn-receipts'

export type DeliveryStatus = 'Not Received' | 'Partially Received' | 'Fully Received'

export const DELIVERY_STATUSES: DeliveryStatus[] = ['Not Received', 'Partially Received', 'Fully Received']

export const PO_HAS_GRN_MESSAGE = 'This PO has a created GRN and cannot be amended.'

/** Only the current released version of a PO can be received against. */
export const GRN_RECEIVABLE_PO_STATUSES = ['Released', 'Partially Received']

export interface DeliveryItem {
  key: string
  item_code: string
  item_name: string
  uom: string
  po_qty: number
  previously_received: number
  remaining: number
}

const round3 = (n: number) => Number(n.toFixed(3))

/** Rows are fetched page by page so a large result is never cut off at the API row limit. */
async function pageAll(make: () => any): Promise<any[]> {
  const out: any[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await make().range(from, from + 999)
    if (error) throw new Error(error.message)
    out.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  return out
}

/**
 * Received quantity per item for each PO, from created (non-draft) GRNs only. An amended GRN is
 * counted once, with its corrected Received Qty. QC results and stock posting never change it.
 */
export async function getReceivedByPo(
  service: SupabaseClient,
  poIds: string[],
): Promise<Map<string, Record<string, number>>> {
  const result = new Map<string, Record<string, number>>()
  const add = (poId: string, key: string, qty: number) => {
    if (!key) return
    const bucket = result.get(poId) ?? {}
    bucket[key] = (bucket[key] ?? 0) + qty
    result.set(poId, bucket)
  }

  for (let i = 0; i < poIds.length; i += 50) {
    const chunk = poIds.slice(i, i + 50)
    const grns = await pageAll(() =>
      service
        .from('grn')
        .select('id, source_id, status, component_code, received_qty')
        .eq('source_type', 'PO')
        .in('source_id', chunk)
        .order('id'),
    )
    const active = grns.filter((g) => g.status !== 'Draft')
    if (active.length === 0) continue

    const linesByGrn = new Map<string, any[]>()
    for (let j = 0; j < active.length; j += 50) {
      const ids = active.slice(j, j + 50).map((g) => g.id)
      const lines = await pageAll(() =>
        service.from('grn_line_items').select('id, grn_id, item_code, received_qty').in('grn_id', ids).order('id'),
      )
      for (const l of lines) {
        const list = linesByGrn.get(l.grn_id) ?? []
        list.push(l)
        linesByGrn.set(l.grn_id, list)
      }
    }

    for (const g of active) {
      const grnLines = linesByGrn.get(g.id)
      if (grnLines && grnLines.length > 0) {
        for (const l of grnLines) add(g.source_id, normCode(l.item_code), Number(l.received_qty) || 0)
      } else {
        add(g.source_id, normCode(g.component_code), Number(g.received_qty) || 0)
      }
    }
  }
  return result
}

export function buildDeliveryItems(po: Record<string, any>, received: Record<string, number>): DeliveryItem[] {
  return collectPoItems(po).map((b) => {
    const previously = received[b.key] ?? 0
    return {
      key: b.key,
      item_code: b.item_code,
      item_name: b.item_name,
      uom: b.uom,
      po_qty: b.po_qty,
      previously_received: round3(previously),
      remaining: Math.max(0, round3(b.po_qty - previously)),
    }
  })
}

export function deliveryStatusOf(items: DeliveryItem[]): DeliveryStatus {
  if (items.length === 0 || !items.some((i) => i.previously_received > 0)) return 'Not Received'
  return items.every((i) => i.remaining <= 0) ? 'Fully Received' : 'Partially Received'
}

/** Delivery Status per PO id. Draft and legacy Planned POs cannot be received, so they get none. */
export async function getDeliveryStatusByPo(
  service: SupabaseClient,
  pos: Record<string, any>[],
): Promise<Map<string, DeliveryStatus>> {
  const eligible = pos.filter((p) => !['Draft', 'Planned'].includes(String(p.status)))
  const received = await getReceivedByPo(service, eligible.map((p) => p.id))
  const out = new Map<string, DeliveryStatus>()
  for (const p of eligible) {
    out.set(p.id, deliveryStatusOf(buildDeliveryItems(p, received.get(p.id) ?? {})))
  }
  return out
}

/** Whether the PO has at least one saved GRN draft and / or one created GRN. */
export async function getGrnPresence(
  service: SupabaseClient,
  poId: string,
): Promise<{ hasCreated: boolean; hasDraft: boolean }> {
  const rows = await pageAll(() =>
    service.from('grn').select('id, status').eq('source_type', 'PO').eq('source_id', poId).order('id'),
  )
  return {
    hasCreated: rows.some((r) => r.status !== 'Draft'),
    hasDraft: rows.some((r) => r.status === 'Draft'),
  }
}

/** A created GRN (any non-draft status, partial receipts included) permanently blocks PO amendment. */
export async function hasCreatedGrn(service: SupabaseClient, poId: string): Promise<boolean> {
  const { data, error } = await service
    .from('grn')
    .select('id')
    .eq('source_type', 'PO')
    .eq('source_id', poId)
    .neq('status', 'Draft')
    .limit(1)
  if (error) throw new Error(error.message)
  return (data ?? []).length > 0
}
