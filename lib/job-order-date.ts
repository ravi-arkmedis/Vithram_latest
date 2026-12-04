import { todayInIst } from '@/lib/work-order-header'

export const JO_PRIORITIES = ['Low', 'Medium', 'High', 'Critical']

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function isRealDate(v: string): boolean {
  if (!ISO_DATE.test(v)) return false
  const d = new Date(`${v}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
}

/** Calendar date (YYYY-MM-DD, India time) of an actual timestamp. */
export function istDateOf(timestamp: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(timestamp))
}

export const EXPECTED_RETURN_REQUIRED_MESSAGE =
  'Release blocked: enter the Expected Return Date before Release & Send.'

/**
 * Expected Return Date rule: optional while the JO is a Draft, required before Release & Send.
 * The same day as the JO Date or any later (including future) date is allowed; an earlier date is not.
 * Returns an error message, or null when the value is allowed.
 */
export function validateExpectedReturnDate(
  returnDate: unknown,
  joDate: unknown,
  requiredForRelease: boolean,
): string | null {
  const value = String(returnDate ?? '').trim()
  if (!value) return requiredForRelease ? EXPECTED_RETURN_REQUIRED_MESSAGE : null
  if (!isRealDate(value)) return 'Expected Return Date must be a valid date.'
  const base = String(joDate ?? '').trim()
  if (isRealDate(base) && value < base) {
    return `Expected Return Date cannot be before the JO Date (${base}).`
  }
  return null
}

/**
 * JO Date rule: not in the future, and not before the linked Work Order's actual Release date.
 * A JO with no Work Order release date can only be dated today.
 * Returns an error message, or null when the date is allowed.
 */
export function validateJoDate(joDate: unknown, woReleaseDate: string | null): string | null {
  const value = String(joDate ?? '').trim()
  if (!isRealDate(value)) return 'JO Date must be a valid date.'
  const today = todayInIst()
  if (value > today) return 'JO Date cannot be a future date.'
  if (woReleaseDate) {
    if (value < woReleaseDate) {
      return `JO Date cannot be before the linked Work Order's Release date (${woReleaseDate}).`
    }
  } else if (value < today) {
    return 'The linked Work Order has no Release date, so JO Date can only be today.'
  }
  return null
}
