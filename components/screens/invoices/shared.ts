export async function jsonFetcher(url: string) {
  const res = await fetch(url)
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error || 'Request failed')
  return json
}

export function money(n: number | string | null | undefined, currency?: string | null): string {
  const value = Number(n) || 0
  const symbol = !currency || currency.toUpperCase() === 'INR' ? '₹' : `${currency} `
  return `${symbol}${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function formatDate(value?: string | null): string {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function todayIso(): string {
  const d = new Date()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

/** One key per form session: a repeated submit of the same request is recognised by the server. */
export function newRequestKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export const transitInsuranceLabel = (v?: string | null) =>
  v === 'customer' ? 'Customer Scope' : v === 'vithram' ? 'Vithram Scope' : ''

export const freightResponsibilityLabel = (v?: string | null) =>
  v === 'prepaid' ? 'Prepaid' : v === 'to_pay' ? 'To Pay' : ''

export const creationModeLabel = (mode: string, hasInvoiced = false) =>
  mode === 'partial' ? 'Partial Invoice' : hasInvoiced ? 'Invoice Remaining Balance' : 'Full Invoice'
