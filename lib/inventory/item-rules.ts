// Shared rules for Inventory Items: quantity display/validation by UOM, planning-level order,
// and legacy status handling. Display helpers never alter stored values.

export type QtyRule = 'whole' | 'decimal2' | 'legacy'

const WHOLE_UOMS = new Set(['nos', 'no', 'pcs', 'pc', 'piece', 'pieces', 'box', 'boxes', 'set', 'sets'])
const DECIMAL2_UOMS = new Set([
  'kg', 'kgs', 'kilogram', 'kilograms',
  'l', 'ltr', 'ltrs', 'litre', 'litres', 'liter', 'liters',
  'm', 'mtr', 'mtrs', 'metre', 'metres', 'meter', 'meters',
])

export function getQtyRuleForUom(...uoms: (string | null | undefined)[]): QtyRule {
  const names = uoms.map(u => String(u ?? '').trim().toLowerCase()).filter(Boolean)
  if (names.some(n => WHOLE_UOMS.has(n))) return 'whole'
  if (names.some(n => DECIMAL2_UOMS.has(n))) return 'decimal2'
  return 'legacy'
}

function trimmed(n: number, decimals: number): string {
  const s = n.toFixed(decimals)
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s
}

/**
 * Display-only formatting. A stored value that does not fit the UOM rule (for example a
 * fractional quantity on a "Nos" Item) is shown as stored so posting errors stay visible.
 */
export function formatQty(value: unknown, rule: QtyRule): string {
  const n = Number(value ?? 0)
  if (!Number.isFinite(n)) return '0'
  if (rule === 'legacy') return n.toFixed(3)
  if (rule === 'whole') return Number.isInteger(n) ? String(n) : trimmed(n, 3)
  const fitsTwo = Math.abs(n * 100 - Math.round(n * 100)) < 1e-6
  return trimmed(n, fitsTwo ? 2 : 3)
}

/** Validates a quantity-like level against the UOM rule. Returns an error message or null. */
export function validateLevelValue(value: number, rule: QtyRule, label: string): string | null {
  if (!Number.isFinite(value) || value < 0) return `${label} must be a number of zero or more.`
  if (rule === 'whole' && !Number.isInteger(value)) return `${label} must be a whole number for this UOM.`
  if (rule === 'decimal2' && Math.abs(value * 100 - Math.round(value * 100)) > 1e-6) {
    return `${label} can have at most two decimal places for this UOM.`
  }
  return null
}

/**
 * Minimum Level <= Reorder Level <= Maximum Level.
 * A Maximum Level of 0 / blank means "not set" and is not compared (same as the over-stock rule).
 */
export function validatePlanningLevels(min: number, reorder: number, max: number | null): string | null {
  if (min > reorder) return 'Minimum Level must be less than or equal to Reorder Level.'
  if (max !== null && max > 0 && reorder > max) return 'Reorder Level must be less than or equal to Maximum Level.'
  return null
}

const LEGACY_INACTIVE = new Set(['inactive', 'discontinued', 'obsolete'])

/** Inactive, or a legacy Discontinued / Obsolete status that is treated as Inactive. */
export function isInactiveLike(status: unknown): boolean {
  return LEGACY_INACTIVE.has(String(status ?? '').trim().toLowerCase())
}
