'use client'

import React from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import useSWR from 'swr'
import { ArrowLeft, AlertCircle, Loader2 } from 'lucide-react'

interface Version {
  amendment_number: number
  created_at: string
  created_by_name: string | null
  order: Record<string, any> | null
}

interface HistoryResponse {
  currentAmendmentNumber: number
  versions: Version[]
}

const FIELDS: Array<{ key: string; label: string }> = [
  { key: 'customer_name', label: 'Customer' },
  { key: 'customer_po_number', label: 'Customer PO No' },
  { key: 'payment_terms', label: 'Payment Terms' },
  { key: 'credit_days', label: 'Credit Days' },
  { key: 'required_delivery_date', label: 'Delivery Date' },
  { key: 'delivery_address', label: 'Delivery Address' },
  { key: 'freight_scope', label: 'Freight Responsibility' },
  { key: 'discount_type', label: 'Discount Type' },
  { key: 'discount_value', label: 'Discount Value' },
  { key: 'tax_type', label: 'Tax Type' },
  { key: 'round_off', label: 'Round Off' },
  { key: 'total_order_value', label: 'Order Total' },
  { key: 'special_requirements', label: 'Comments' },
]

const fetcher = (url: string) =>
  fetch(url).then(async (r) => {
    const json = await r.json()
    if (!r.ok) throw new Error(json.error || 'Failed to load history')
    return json
  })

function formatDateTime(value: string) {
  return new Date(value).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function display(value: unknown) {
  if (value === null || value === undefined || value === '') return ''
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function diff(prev: Record<string, any> | null, next: Record<string, any> | null) {
  if (!prev || !next) return []
  return FIELDS.filter((f) => display(prev[f.key]) !== display(next[f.key])).map((f) => ({
    label: f.label,
    previous: display(prev[f.key]),
    next: display(next[f.key]),
  }))
}

export default function OrderHistoryPage() {
  const params = useParams()
  const id = params?.id as string
  const { data, error, isLoading } = useSWR<HistoryResponse>(id ? `/api/orders/${id}/amendments` : null, fetcher)

  const versions = data?.versions ?? []
  const ocNumber = versions[0]?.order?.order_number as string | undefined
  const newestFirst = [...versions].reverse()

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-200 px-6 py-4 flex items-center gap-3">
        <Link
          href="/dashboard/orders"
          className="w-9 h-9 flex items-center justify-center border border-gray-200 rounded-lg hover:bg-gray-100 transition-colors"
          aria-label="Back to orders"
        >
          <ArrowLeft size={16} className="text-gray-600" />
        </Link>
        <div>
          <h1 className="text-xl font-semibold text-gray-800">OC Amendment History {ocNumber ? `— ${ocNumber}` : ''}</h1>
          <p className="text-xs text-gray-500 mt-0.5">Every saved version of this OC, newest first</p>
        </div>
      </div>

      <div className="px-6 py-6 max-w-5xl mx-auto space-y-4">
        {isLoading ? (
          <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-gray-400">
            <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
            Loading history...
          </div>
        ) : error ? (
          <div className="p-6 rounded-xl bg-red-50 border border-red-200 text-red-800 flex items-start gap-2">
            <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
            <p className="text-sm">{error.message}</p>
          </div>
        ) : data && versions.length === 0 ? (
          <div className="bg-white border border-gray-200 rounded-xl p-8 text-center text-sm text-gray-400">
            This OC has not been amended. Current version: Amendment {data.currentAmendmentNumber}.
          </div>
        ) : (
          newestFirst.map((v) => {
            const prev = versions.find((p) => p.amendment_number === v.amendment_number - 1) ?? null
            const changes = v.amendment_number === 0 ? [] : diff(prev?.order ?? null, v.order)
            const isCurrent = v.amendment_number === data?.currentAmendmentNumber
            return (
              <div key={v.amendment_number} className="bg-white border border-gray-200 rounded-xl overflow-hidden">
                <div className="px-5 py-3 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-gray-800">
                    {v.amendment_number === 0 ? 'Original OC' : 'Amended'} · Amendment {v.amendment_number}
                    {isCurrent && (
                      <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-700">
                        Current
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-gray-500">
                    {v.created_by_name ?? 'Unknown user'} · {formatDateTime(v.created_at)}
                  </p>
                </div>
                {v.amendment_number > 0 &&
                  (changes.length === 0 ? (
                    <p className="px-5 py-3 text-xs text-gray-400">No tracked field changes (line items or other details may differ).</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="bg-gray-50 text-xs text-gray-500 font-semibold uppercase tracking-wide">
                            <th className="text-left px-5 py-2">Field</th>
                            <th className="text-left px-5 py-2">Previous</th>
                            <th className="text-left px-5 py-2">New</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                          {changes.map((c) => (
                            <tr key={c.label}>
                              <td className="px-5 py-2 text-gray-700 whitespace-nowrap">{c.label}</td>
                              <td className="px-5 py-2 text-gray-500 whitespace-pre-wrap break-words max-w-xs">{c.previous || '—'}</td>
                              <td className="px-5 py-2 text-gray-800 whitespace-pre-wrap break-words max-w-xs">{c.next || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
