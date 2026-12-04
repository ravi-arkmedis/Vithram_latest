// Shared rules for the single component a Work Order is created for.
// An Item is eligible only when it is Active and its Preferred Fulfillment Method is a
// Production method. Purchase-method and Inactive Items are never eligible.

export type ProductionGroup = 'in_house' | 'outsourced'

export const PRODUCTION_GROUPS: { key: ProductionGroup; label: string }[] = [
  { key: 'in_house', label: 'Production — In-House' },
  { key: 'outsourced', label: 'Production — Outsourced' },
]

export function productionGroupOf(fulfillmentName: unknown): ProductionGroup | null {
  const name = String(fulfillmentName ?? '').trim()
  if (/^production\s*[—–-]\s*in-?\s?house$/i.test(name)) return 'in_house'
  if (/^production\s*[—–-]\s*outsourced$/i.test(name)) return 'outsourced'
  return null
}

export function isActiveItemStatus(status: unknown): boolean {
  return String(status ?? '').trim().toLowerCase() === 'active'
}

export function isEligibleWoComponent(item: { status?: unknown; fulfillment_name?: unknown }): boolean {
  return isActiveItemStatus(item.status) && productionGroupOf(item.fulfillment_name) !== null
}

export function qcRequiredLabel(value: unknown): 'Yes' | 'No' {
  return value === true ? 'Yes' : 'No'
}

export type ResolvedWoComponent = {
  inventory_item_id: string
  component_code: string
  component_name: string
  component_category: string | null
  uom: string | null
  qc_required: 'Yes' | 'No'
  // Authoritative Inventory values, read-only for the Work Order.
  current_stock: number
  min_level: number | null
}

// Work Order Qty reuses the precision Inventory already stores quantities with (3 decimals).
export const WO_QTY_MAX_DECIMALS = 3
const WO_QTY_MAX = 999999999.999

export function hasValidQtyPrecision(qty: number): boolean {
  return Math.abs(qty * 1000 - Math.round(qty * 1000)) < 1e-6
}

// Returns an error message when the quantity is not a usable number; null when it is acceptable
// (zero is acceptable here — it is an incomplete value that only Release rejects).
export function checkWoQtyFormat(qty: number): string | null {
  if (!Number.isFinite(qty)) return 'Work Order Qty must be a number.'
  if (qty < 0) return 'Work Order Qty cannot be negative.'
  if (qty > WO_QTY_MAX) return 'Work Order Qty is too large.'
  if (!hasValidQtyPrecision(qty)) return `Work Order Qty allows at most ${WO_QTY_MAX_DECIMALS} decimal places.`
  return null
}

// Shortage Qty = max(0, Minimum Level − Current Stock). Null when no Minimum Level is
// configured (Inventory stores an unset level as 0), so zero is never assumed.
export function computeShortageQty(currentStock: number, minLevel: number | null | undefined): number | null {
  const min = Number(minLevel)
  if (minLevel === null || minLevel === undefined || !Number.isFinite(min) || min <= 0) return null
  return Math.max(0, Math.round((min - currentStock) * 1000) / 1000)
}

// Loads the Item from Inventory and returns the authoritative component details,
// or an error message when the Item is missing or not eligible.
export async function resolveWoComponent(
  service: any,
  inventoryItemId: string,
): Promise<{ component?: ResolvedWoComponent; error?: string; status?: number }> {
  const { data, error } = await service
    .from('inventory_items')
    .select(`
      id, item_code, item_name, status, qc_required, current_stock, min_level,
      inventory_categories ( name ),
      inventory_uoms ( name, abbreviation ),
      inventory_fulfillment_methods ( name )
    `)
    .eq('id', inventoryItemId)
    .maybeSingle()

  if (error) return { error: error.message, status: 500 }
  if (!data) return { error: 'The selected component Item was not found in Inventory.', status: 400 }

  const row: any = data
  if (!isActiveItemStatus(row.status)) {
    return { error: `Item ${row.item_code} is not Active and cannot be used as a work order component.`, status: 400 }
  }
  if (productionGroupOf(row.inventory_fulfillment_methods?.name) === null) {
    return {
      error: `Item ${row.item_code} is not a Production — In-House or Production — Outsourced Item and cannot be used as a work order component.`,
      status: 400,
    }
  }

  return {
    component: {
      inventory_item_id: row.id,
      component_code: row.item_code,
      component_name: row.item_name,
      component_category: row.inventory_categories?.name ?? null,
      uom: row.inventory_uoms?.abbreviation ?? row.inventory_uoms?.name ?? null,
      qc_required: qcRequiredLabel(row.qc_required),
      current_stock: Number(row.current_stock) || 0,
      min_level: row.min_level === null || row.min_level === undefined ? null : Number(row.min_level),
    },
  }
}
