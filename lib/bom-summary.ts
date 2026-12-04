/** BOM Explosion summary uses quantities, not component-line counts.
 * Different units are never summed into a single quantity.
 * The summary covers BOM component lines at all levels; multi-level
 * manufacturing requirements remain distinct from stock reservations.
 */
export interface BomSummaryItem {
  item_code: string
  uom_abbr: string | null
  required_qty: number
  available_qty: number
  shortage_qty: number
  preferred_method: string | null
  status: string
}

type QuantityField = 'required_qty' | 'available_qty' | 'shortage_qty'

export function groupBomQuantities(items: BomSummaryItem[], field: QuantityField) {
  const values = new Map<string, number>()
  for (const item of items) {
    const unit = item.uom_abbr?.trim() || 'Unspecified UOM'
    const qty = Number(item[field])
    if (!Number.isFinite(qty)) continue
    values.set(unit, (values.get(unit) ?? 0) + Math.max(0, qty))
  }
  return [...values].map(([uom, quantity]) => ({ uom, quantity }))
    .sort((a, b) => a.uom.localeCompare(b.uom))
}

export function classifyBomAction(item: BomSummaryItem): 'buy' | 'make' | 'unassigned' {
  const method = (item.preferred_method || '').toLowerCase()
  if (method.includes('buy') || method.includes('purchase') || item.status === 'to_be_procured') return 'buy'
  if (method.includes('production') || method.includes('manufacture') || method.includes('make') || method.includes('work') || method.includes('sub') || item.status === 'to_be_built') return 'make'
  return 'unassigned'
}

export function bomSummary(items: BomSummaryItem[]) {
  const shortages = items.filter(item => Number(item.shortage_qty) > 0)
  const make = shortages.filter(item => classifyBomAction(item) === 'make')
  const buy = shortages.filter(item => classifyBomAction(item) === 'buy')
  const unassigned = shortages.filter(item => classifyBomAction(item) === 'unassigned')
  return {
    componentTypes: new Set(items.map(item => item.item_code)).size,
    shortageTypes: new Set(shortages.map(item => item.item_code)).size,
    required: groupBomQuantities(items, 'required_qty'),
    available: groupBomQuantities(items, 'available_qty'),
    shortage: groupBomQuantities(shortages, 'shortage_qty'),
    make: groupBomQuantities(make, 'shortage_qty'),
    buy: groupBomQuantities(buy, 'shortage_qty'),
    unassigned: groupBomQuantities(unassigned, 'shortage_qty'),
    makeTypes: new Set(make.map(item => item.item_code)).size,
    buyTypes: new Set(buy.map(item => item.item_code)).size,
    unassignedTypes: new Set(unassigned.map(item => item.item_code)).size,
  }
}
