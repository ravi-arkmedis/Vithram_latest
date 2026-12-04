// Shared dd/mm/yyyy helpers for the BOM Date and Rev Date fields.
// Dates are stored as TEXT in bom_master, so the canonical stored/displayed form is dd/mm/yyyy.

export interface DateParts {
  day: number
  month: number // 1-12
  year: number
}

function isRealDate(day: number, month: number, year: number): boolean {
  if (year < 1900 || year > 2100) return false
  if (month < 1 || month > 12) return false
  if (day < 1) return false
  const daysInMonth = new Date(year, month, 0).getDate()
  return day <= daysInMonth
}

/** Parses dd/mm/yyyy (also accepts legacy dd.mm.yyyy and dd-mm-yyyy). Returns null if not a real calendar date. */
export function parseBomDate(value: string | null | undefined): DateParts | null {
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(String(value ?? '').trim())
  if (!m) return null
  const day = Number(m[1])
  const month = Number(m[2])
  const year = Number(m[3])
  return isRealDate(day, month, year) ? { day, month, year } : null
}

export function formatBomDate(parts: DateParts): string {
  return `${String(parts.day).padStart(2, '0')}/${String(parts.month).padStart(2, '0')}/${parts.year}`
}

/** Returns the canonical dd/mm/yyyy string, or null when the value is not a valid calendar date. */
export function normalizeBomDate(value: string | null | undefined): string | null {
  const parts = parseBomDate(value)
  return parts ? formatBomDate(parts) : null
}

/** For reopening saved BOMs: show valid legacy dotted dates as dd/mm/yyyy, leave anything else untouched. */
export function displayBomDate(value: string | null | undefined): string {
  const raw = String(value ?? '')
  return normalizeBomDate(raw) ?? raw
}
