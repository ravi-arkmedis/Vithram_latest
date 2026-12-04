import type { SupabaseClient } from '@supabase/supabase-js'
import { findPriorStockActivity } from '@/lib/inventory/stock-guards'

export const UOM_LOCK_MESSAGE =
  'UOM cannot be changed because this Item has been used in a BOM or a posted stock transaction.'

/**
 * Items whose UOM must stay fixed: referenced by any BOM line / product link, or with any posted
 * stock transaction. A zero stock balance does not lift the lock because the history still exists.
 * Returns item id -> reason.
 */
export async function findUomLockedItems(
  service: SupabaseClient,
  items: { id: string; current_stock: unknown }[],
): Promise<Map<string, string>> {
  const locked = new Map<string, string>()
  for (let i = 0; i < items.length; i += 100) {
    const chunk = items.slice(i, i + 100)
    const ids = chunk.map(c => c.id)

    const stock = await findPriorStockActivity(service, chunk)
    stock.forEach((_v, id) => locked.set(id, 'stock_transaction'))

    const [bom, links] = await Promise.all([
      service.from('order_bom_items').select('inventory_item_id').in('inventory_item_id', ids),
      service.from('product_item_links').select('item_id').in('item_id', ids),
    ])
    for (const r of bom.data ?? []) {
      const id = (r as any).inventory_item_id as string | null
      if (id && !locked.has(id)) locked.set(id, 'bom')
    }
    for (const r of links.data ?? []) {
      const id = (r as any).item_id as string | null
      if (id && !locked.has(id)) locked.set(id, 'bom')
    }
  }
  return locked
}
