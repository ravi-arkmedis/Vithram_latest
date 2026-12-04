/* eslint-disable @typescript-eslint/no-explicit-any */
export type Row = Record<string, any>

export interface CrmMeta {
  setupRequired: boolean
  me: { id: string; name: string; role: string; level: string }
  salesManagers: { id: string; name: string; role?: string }[]
  users: { id: string; name: string; role?: string }[]
  customers: Row[]
  products: Row[]
  distributors: Row[]
  regions: string[]
}

export interface CrmFilters {
  month: string
  salesManagerId: string
  channel: string
  region: string
}

export const fetcher = async (url: string) => {
  const res = await fetch(url)
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(json.error || 'Request failed'), { status: res.status })
  return json
}

export async function send<T = any>(method: 'POST' | 'PATCH' | 'DELETE', url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error || 'Request failed')
  return json as T
}

export function qs(params: Record<string, string | null | undefined>) {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v)
  const s = sp.toString()
  return s ? `?${s}` : ''
}

export const inr = (n: unknown) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(n) || 0)

export const todayStr = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10)
export const monthNow = () => todayStr().slice(0, 7)

export function fmtDate(d: unknown) {
  if (!d) return '—'
  const s = String(d).slice(0, 10)
  const [y, m, day] = s.split('-')
  return y && m && day ? `${day}-${m}-${y}` : s
}

export function mondayOf(date = todayStr()) {
  const d = new Date(`${date}T00:00:00Z`)
  const dow = (d.getUTCDay() + 6) % 7
  d.setUTCDate(d.getUTCDate() - dow)
  return d.toISOString().slice(0, 10)
}

export function addDaysStr(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export const label = (v: unknown) =>
  String(v ?? '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())

export const OUTCOMES = [
  { value: 'opportunity', label: 'Opportunity' },
  { value: 'quotation_required', label: 'Quotation required' },
  { value: 'order_won', label: 'Order won' },
  { value: 'follow_up', label: 'Follow-up needed' },
  { value: 'lost', label: 'Lost' },
  { value: 'no_interest', label: 'No interest' },
]
