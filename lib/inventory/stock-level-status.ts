// Read-only Inventory Master stock level classification. Do not reuse for Min Max alerts.
// Available Stock is computed by computeStockDisplay, never read from a stale stored field.
export const STOCK_LEVEL_STATUSES = [
  'below_min', 'at_min', 'below_reorder', 'at_reorder',
  'adequate', 'at_max', 'over_stock',
] as const

export type StockLevelStatus = typeof STOCK_LEVEL_STATUSES[number]

export const STOCK_LEVEL_LABELS: Record<StockLevelStatus, string> = {
  below_min: 'Below Min Level',
  at_min: 'At Min Level',
  below_reorder: 'Below Reorder Level',
  at_reorder: 'At Reorder Level',
  adequate: 'Adequate Stock',
  at_max: 'At Maximum Level',
  over_stock: 'Overstock',
}

// Earlier equality rules intentionally win when saved thresholds coincide.
// Invalid/unavailable stock or thresholds yield no status, rather than an invented value.
export function classifyStockLevel(
  available: number | null,
  minimum: number | null,
  reorder: number | null,
  maximum: number | null,
): StockLevelStatus | null {
  if ([available, minimum, reorder, maximum].some(v => v === null || !Number.isFinite(v))) return null
  const a = available as number
  const min = minimum as number
  const r = reorder as number
  const max = maximum as number
  if (a < min) return 'below_min'
  if (a === min) return 'at_min'
  if (a > min && a < r) return 'below_reorder'
  if (a === r && a > min) return 'at_reorder'
  if (a > r && a < max) return 'adequate'
  if (a === max) return 'at_max'
  if (a > max) return 'over_stock'
  // Inconsistent historical thresholds cannot be classified under the saved rules.
  return null
}

export function stockLevelNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}
