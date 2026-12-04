/**
 * Planning-only BOM seed logic shared by Order Creation and Regenerate BOM.
 * The frozen BOM Master revision is the source of component quantities.
 * No function in this module writes to inventory_items.
 */
import { createClient as createServiceClient } from '@supabase/supabase-js'

type Service = ReturnType<typeof createServiceClient>
type BomPart = { itemId: string; quantity: number }

type Resolution = { parts: BomPart[]; source: 'bom_master' | 'legacy_mapping' }

export async function resolveBomParts(
  service: Service,
  productId: string,
  frozenBomMasterId?: string | null,
): Promise<Resolution> {
  let master: { id: string; rows: unknown } | null = null
  if (frozenBomMasterId) {
    const res = await service.from('bom_master').select('id, rows').eq('id', frozenBomMasterId).maybeSingle()
    if (res.error || !res.data) throw Error(`The BOM Master revision linked to this order is missing: ${res.error?.message ?? frozenBomMasterId}`)
    master = res.data
  } else {
    const res = await service.from('bom_master')
      .select('id, rows').eq('product_id', productId)
      .order('updated_at', { ascending: false }).limit(1).maybeSingle()
    if (res.error) throw Error(`Unable to read BOM Master: ${res.error.message}`)
    master = res.data
  }

  if (master) {
    if (!Array.isArray(master.rows) || master.rows.length === 0) {
      throw Error('The selected BOM Master has no component rows. Correct it before explosion.')
    }
    const parts: BomPart[] = []
    for (const [index, raw] of master.rows.entries()) {
      const row = raw as Record<string, unknown>
      const itemId = String(row?.item_id ?? '').trim()
      const quantity = Number(row?.qty)
      if (!itemId || !Number.isFinite(quantity) || quantity <= 0) {
        throw Error(`BOM Master line ${index + 1} has no Inventory Item or an invalid quantity.`)
      }
      parts.push({ itemId, quantity })
    }
    return { parts, source: 'bom_master' }
  }

  // Compatibility for older products that do not yet have a saved BOM Master.
  // Never substitute mapping quantities when a saved BOM Master exists.
  const links = await service.from('product_item_links').select('item_id, quantity').eq('product_id', productId)
  if (links.error) throw Error(`Unable to read legacy component mapping: ${links.error.message}`)
  const parts: BomPart[] = []
  for (const row of links.data ?? []) {
    const itemId = String(row.item_id ?? '').trim()
    const quantity = Number(row.quantity)
    if (!itemId || !Number.isFinite(quantity) || quantity <= 0) {
      throw Error('A product-component mapping has an invalid item or quantity.')
    }
    parts.push({ itemId, quantity })
  }
  return { parts, source: 'legacy_mapping' }
}

export async function fetchBomInventoryItem(service: Service, itemId: string) {
  const { data, error } = await service.from('inventory_items').select(`
    id, item_code, item_name, level, parent_id,
    current_stock, reserved_stock, available_stock,
    inventory_uoms ( abbreviation ),
    inventory_fulfillment_methods ( name )
  `).eq('id', itemId).maybeSingle()
  if (error || !data) throw Error(`BOM component ${itemId} not found in Inventory: ${error?.message ?? 'missing record'}`)
  return data
}

export function bomStatus(shortage: number, preferredMethod: string) {
  if (shortage <= 0) return 'available'
  const method = preferredMethod.toLowerCase()
  if (method.includes('buy') || method.includes('purchase')) return 'to_be_procured'
  if (method.includes('make') || method.includes('work') || method.includes('manufacture') || method.includes('production')) return 'to_be_built'
  return 'shortage'
}

export async function insertBomPart(
  service: Service, bomId: string, item: any, orderQuantity: number, quantityPerProduct: number,
) {
  const required = orderQuantity * quantityPerProduct
  if (!Number.isFinite(required) || required <= 0) throw Error('Invalid BOM component requirement.')
  const current = Number(item.current_stock ?? 0)
  const reserved = Number(item.reserved_stock ?? 0)
  const available = Math.max(0, Math.min(current, Number(item.available_stock ?? current - reserved)))
  const shortage = Math.max(0, required - available)
  const method = item.inventory_fulfillment_methods?.name ?? ''
  const { error } = await service.from('order_bom_items').insert({
    order_bom_id: bomId, parent_bom_item_id: null, inventory_item_id: item.id,
    item_code: item.item_code, item_name: item.item_name, bom_level: 1,
    uom_abbr: item.inventory_uoms?.abbreviation ?? null,
    preferred_method: method || null, required_qty: required,
    available_qty: available, reserved_qty: reserved,
    shortage_qty: shortage, status: bomStatus(shortage, method),
  })
  if (error) throw Error(`Unable to create BOM component ${item.item_code}: ${error.message}`)
}
