import type { SupabaseClient } from '@supabase/supabase-js'

export type PriorActivity = 'opening_posted' | 'other_transaction'

// Opening Stock must be an Item's first posted stock transaction. An Item has
// prior activity when it already has a row in the opening/correction ledger,
// a receipt/issue row in stores_transactions, or a non-zero current stock
// (which can only come from a movement posted elsewhere).
export async function findPriorStockActivity(
  service: SupabaseClient,
  items: { id: string; current_stock: unknown }[],
): Promise<Map<string, PriorActivity>> {
  const result = new Map<string, PriorActivity>()
  if (items.length === 0) return result

  const ids = items.map(i => i.id)

  const [{ data: ledger }, { data: stores }] = await Promise.all([
    service.from('inventory_stock_transactions').select('item_id, transaction_type').in('item_id', ids),
    service.from('stores_transactions').select('inventory_item_id').in('inventory_item_id', ids),
  ])

  for (const row of ledger ?? []) {
    const id = (row as any).item_id as string
    if ((row as any).transaction_type === 'opening_stock') {
      result.set(id, 'opening_posted')
    } else if (!result.has(id)) {
      result.set(id, 'other_transaction')
    }
  }

  for (const row of stores ?? []) {
    const id = (row as any).inventory_item_id as string | null
    if (id && !result.has(id)) result.set(id, 'other_transaction')
  }

  for (const item of items) {
    if (!result.has(item.id) && (Number(item.current_stock) || 0) !== 0) {
      result.set(item.id, 'other_transaction')
    }
  }

  return result
}
