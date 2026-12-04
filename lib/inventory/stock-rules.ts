// Shared quantity / date rules for Opening Stock (manual + Excel import) and
// Correct Stock. Used by both the API routes (authoritative) and the forms
// (early feedback), so the two can never drift apart.

const WHOLE_UNITS = new Set([
  'nos', 'no', 'number', 'numbers',
  'pcs', 'pc', 'piece', 'pieces',
  'box', 'boxes',
  'set', 'sets',
])

const TWO_DECIMAL_UNITS = new Set([
  'kg', 'kgs', 'kilogram', 'kilograms',
  'ltr', 'ltrs', 'l', 'litre', 'litres', 'liter', 'liters',
  'mtr', 'mtrs', 'm', 'metre', 'metres', 'meter', 'meters',
])

// Fallback for UOMs the business has not given a rule for (e.g. Roll):
// keep the ledger's original 3-decimal precision so nothing existing breaks.
const DEFAULT_DECIMALS = 3

export function getUomDecimals(abbr?: string | null, name?: string | null): number {
  for (const raw of [abbr, name]) {
    const key = (raw ?? '').trim().toLowerCase()
    if (!key) continue
    if (WHOLE_UNITS.has(key)) return 0
    if (TWO_DECIMAL_UNITS.has(key)) return 2
  }
  return DEFAULT_DECIMALS
}

export function describeUomRule(decimals: number): string {
  if (decimals === 0) return 'whole numbers only'
  return `up to ${decimals} decimal place${decimals === 1 ? '' : 's'}`
}

export type QuantityCheck =
  | { ok: true; value: number }
  | { ok: false; error: string }

// Validates a quantity exactly as entered. Never rounds: a value with more
// precision than the UOM allows is rejected.
export function validateQuantity(
  raw: unknown,
  decimals: number,
  label: string,
  uomLabel?: string | null,
): QuantityCheck {
  if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) {
    return { ok: false, error: `${label} is required and must be zero or a positive number.` }
  }

  const text = typeof raw === 'number' ? String(raw) : String(raw).trim()
  if (!/^\d+(\.\d+)?$/.test(text)) {
    return { ok: false, error: `${label} is required and must be zero or a positive number.` }
  }

  const fraction = (text.split('.')[1] ?? '').replace(/0+$/, '')
  if (fraction.length > decimals) {
    const unit = uomLabel ? ` for ${uomLabel}` : ''
    return {
      ok: false,
      error: `${label} must be ${describeUomRule(decimals)}${unit}. The quantity was not changed or rounded.`,
    }
  }

  const value = Number(text)
  if (!Number.isFinite(value)) {
    return { ok: false, error: `${label} is not a valid number.` }
  }
  return { ok: true, value }
}

// Avoids floating point drift (e.g. 0.1 + 0.2) when combining ledger values.
export function roundStock(n: number): number {
  return Math.round((n + Number.EPSILON) * 1000) / 1000
}

// Formats a quantity using the UOM's precision. If a legacy stored value
// carries more precision than the rule allows, the full value is shown so
// existing data is never visually altered.
export function formatQuantity(n: number | string | null | undefined, decimals: number): string {
  const num = Number(n ?? 0)
  if (!Number.isFinite(num)) return '0'
  const fixed = num.toFixed(decimals)
  if (Number(fixed) === num) return fixed
  return num.toFixed(DEFAULT_DECIMALS)
}

const IST = 'Asia/Kolkata'

function toIsoDateInIst(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d)
}

export function todayIso(): string {
  return toIsoDateInIst(new Date())
}

export function dateIsoFromTimestamp(ts: string | null | undefined): string | null {
  if (!ts) return null
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return null
  return toIsoDateInIst(d)
}

export function isValidIsoDate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

// As On Date must fall between the item's creation date and today, inclusive.
export function validateAsOnDate(
  date: unknown,
  itemCreatedAt: string | null | undefined,
): { ok: true } | { ok: false; error: string } {
  if (!isValidIsoDate(date)) {
    return { ok: false, error: 'As On Date is required and must be a valid date.' }
  }
  const today = todayIso()
  if (date > today) {
    return { ok: false, error: 'As On Date cannot be a future date.' }
  }
  const created = dateIsoFromTimestamp(itemCreatedAt)
  if (created && date < created) {
    return { ok: false, error: `As On Date cannot be before the Item creation date (${created}).` }
  }
  return { ok: true }
}

export const OPENING_ALREADY_POSTED_MESSAGE =
  'Opening Stock has already been posted for this Item. Use Correct Stock instead.'
export const OPENING_NOT_FIRST_MESSAGE =
  'Opening Stock must be the first stock transaction for this Item. A stock transaction already exists - use Correct Stock instead.'
export const REACTIVATE_BEFORE_CORRECTION_MESSAGE = 'Reactivate this Item before correcting stock.'
