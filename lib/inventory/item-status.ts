import type { SupabaseClient } from '@supabase/supabase-js'

export const ITEM_STATUSES = ['active', 'inactive'] as const
export type ItemStatusValue = (typeof ITEM_STATUSES)[number]

export function isInactiveStatus(status: unknown): boolean {
  return String(status ?? '').trim().toLowerCase() === 'inactive'
}

// A document in one of these states is finished: it is a historical link only.
const TERMINAL_STATUSES = new Set([
  'completed', 'closed', 'cancelled', 'canceled', 'rejected', 'received',
  'fully received', 'delivered', 'dispatched', 'short closed', 'short-closed', 'void',
])

function isTerminal(status: unknown): boolean {
  return TERMINAL_STATUSES.has(String(status ?? '').trim().toLowerCase())
}

export interface ItemReference {
  kind: string
  ref: string
  status: string | null
  // true = open document that blocks deactivation; false = historical / informational link
  active: boolean
}

export interface ItemStatusImpact {
  current_stock: number
  references: ItemReference[]
  active_references: ItemReference[]
  historical_references: ItemReference[]
  blocked: boolean
  block_reasons: string[]
}

async function safe<T>(run: () => PromiseLike<{ data: T | null; error: unknown }>): Promise<T | null> {
  try {
    const { data, error } = await run()
    if (error) return null
    return data
  } catch {
    return null
  }
}

// Collects every document that references an item. Open WO / JO / PO documents (and open
// customer orders carrying the item in their BOM) are active dependencies; finished ones and
// product links are historical/informational and never block a status change.
export async function getItemStatusImpact(
  service: SupabaseClient,
  itemId: string,
  currentStock: number,
): Promise<ItemStatusImpact> {
  const references: ItemReference[] = []

  const workOrders = await safe<any[]>(() =>
    service.from('work_orders').select('wo_number, status').eq('inventory_item_id', itemId),
  )
  for (const r of workOrders ?? []) {
    references.push({ kind: 'Work Order', ref: r.wo_number, status: r.status ?? null, active: !isTerminal(r.status) })
  }

  const purchaseOrders = await safe<any[]>(() =>
    service.from('purchase_orders').select('po_number, status').eq('inventory_item_id', itemId),
  )
  for (const r of purchaseOrders ?? []) {
    references.push({ kind: 'Purchase Order', ref: r.po_number, status: r.status ?? null, active: !isTerminal(r.status) })
  }

  const jobOrders = await safe<any[]>(() =>
    service.from('job_orders').select('jo_number, status').eq('inventory_item_id', itemId),
  )
  for (const r of jobOrders ?? []) {
    references.push({ kind: 'Job Order', ref: r.jo_number, status: r.status ?? null, active: !isTerminal(r.status) })
  }

  const joMaterials = await safe<any[]>(() =>
    service
      .from('job_order_materials')
      .select('job_orders ( jo_number, status )')
      .eq('inventory_item_id', itemId),
  )
  const seenJo = new Set(references.filter(r => r.kind === 'Job Order').map(r => r.ref))
  for (const r of joMaterials ?? []) {
    const jo = Array.isArray(r.job_orders) ? r.job_orders[0] : r.job_orders
    if (!jo?.jo_number || seenJo.has(jo.jo_number)) continue
    seenJo.add(jo.jo_number)
    references.push({ kind: 'Job Order (material)', ref: jo.jo_number, status: jo.status ?? null, active: !isTerminal(jo.status) })
  }

  let bomLines = await safe<any[]>(() =>
    service
      .from('order_bom_items')
      .select('order_bom ( orders ( order_number, order_status ) )')
      .eq('inventory_item_id', itemId),
  )
  let bomHasStatus = true
  if (bomLines === null) {
    bomHasStatus = false
    bomLines = await safe<any[]>(() =>
      service
        .from('order_bom_items')
        .select('order_bom ( orders ( order_number ) )')
        .eq('inventory_item_id', itemId),
    )
  }
  const seenOrders = new Set<string>()
  for (const r of bomLines ?? []) {
    const bom = Array.isArray(r.order_bom) ? r.order_bom[0] : r.order_bom
    const order = Array.isArray(bom?.orders) ? bom.orders[0] : bom?.orders
    if (!order?.order_number || seenOrders.has(order.order_number)) continue
    seenOrders.add(order.order_number)
    const status = bomHasStatus ? (order.order_status ?? null) : null
    references.push({
      kind: 'Customer Order (BOM)',
      ref: order.order_number,
      status,
      active: status !== null && !isTerminal(status),
    })
  }

  const productLinks = await safe<any[]>(() =>
    service.from('product_item_links').select('product_master ( product_code )').eq('item_id', itemId),
  )
  for (const r of productLinks ?? []) {
    const p = Array.isArray(r.product_master) ? r.product_master[0] : r.product_master
    if (p?.product_code) references.push({ kind: 'Product Link', ref: p.product_code, status: null, active: false })
  }

  const routings = await safe<any[]>(() =>
    service.from('component_routings').select('routing_code, status').eq('component_id', itemId),
  )
  for (const r of routings ?? []) {
    references.push({ kind: 'Component Routing', ref: r.routing_code, status: r.status ?? null, active: false })
  }

  const active_references = references.filter(r => r.active)
  const historical_references = references.filter(r => !r.active)

  const block_reasons: string[] = []
  const stock = Number(currentStock) || 0
  if (stock !== 0) block_reasons.push(`Current Stock is ${stock}. Reduce it to zero before deactivating.`)
  if (active_references.length > 0) {
    block_reasons.push(`${active_references.length} active dependency reference(s) are still open.`)
  }

  return {
    current_stock: stock,
    references,
    active_references,
    historical_references,
    blocked: block_reasons.length > 0,
    block_reasons,
  }
}
