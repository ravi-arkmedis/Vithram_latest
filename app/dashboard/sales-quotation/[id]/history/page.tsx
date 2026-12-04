'use client'

import React from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import useSWR from 'swr'
import { ArrowLeft, AlertCircle, Loader2, Eye } from 'lucide-react'

interface Change {
  field: string
  label: string
  previous: string
  new: string
}

interface HistoryEntry {
  id: string
  quotation_id: string
  sq_number: string | null
  amendment: string | null
  action: 'created' | 'amended'
  user_name: string | null
  changes: Change[]
  created_at: string
}

interface Version {
  id: string
  amendment: string | null
  sq_date: string | null
  created_at: string
  is_latest: boolean
}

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

export default function SalesQuotationHistoryPage() {
  const params = useParams()
  const id = params?.id as string
  const { data, error, isLoading } = useSWR<{ sqNumber: string | null; history: HistoryEntry[]; versions: Version[] }>(
    id ? `/api/sales-quotations/${id}/history` : null,
    fetcher,
  )

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-200 px-6 py-4 flex items-center gap-3">
        <Link
          href={`/dashboard/sales-quotation/${id}`}
          className="w-9 h-9 flex items-center justify-center border border-gray-200 rounded-lg hover:bg-gray-100 transition-colors"
          aria-label="Back to quotation"
        >
          <ArrowLeft size={16} className="text-gray-600" />
        </Link>
        <div>
          <h1 className="text-xl font-semibold text-gray-800">
            Quotation History {data?.sqNumber ? `— ${data.sqNumber}` : ''}
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">Creation and every saved amendment, newest first</p>
        </div>
      </div>

      <div className="px-6 py-6 max-w-5xl mx-auto space-y-5">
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
        ) : data ? (
          <>
            <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
              <p className="px-5 py-3 border-b border-gray-100 text-sm font-semibold text-gray-700">Versions</p>
              <ul className="divide-y divide-gray-50">
                {data.versions.map((v) => (
                  <li key={v.id} className="px-5 py-3 flex items-center justify-between gap-3 text-sm">
                    <span className="text-gray-700">
                      Amendment {v.amendment ?? '0'}
                      {v.is_latest && (
                        <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-700">
                          Latest
                        </span>
                      )}
                      <span className="ml-2 text-xs text-gray-400">{formatDateTime(v.created_at)}</span>
                    </span>
                    <Link
                      href={`/dashboard/sales-quotation/${v.id}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-gray-200 text-xs text-gray-600 hover:bg-gray-100 transition-colors"
                    >
                      <Eye size={12} /> View / Download
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-3">
              {data.history.length === 0 ? (
                <div className="bg-white border border-gray-200 rounded-xl p-8 text-center text-sm text-gray-400">
                  No history recorded for this quotation.
                </div>
              ) : (
                data.history.map((h) => (
                  <div key={h.id} className="bg-white border border-gray-200 rounded-xl overflow-hidden">
                    <div className="px-5 py-3 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-gray-800">
                        {h.action === 'created' ? 'Created' : 'Amended'} — {h.sq_number ?? '—'} · Amendment{' '}
                        {h.amendment ?? '0'}
                      </p>
                      <p className="text-xs text-gray-500">
                        {h.user_name ?? 'Unknown user'} · {formatDateTime(h.created_at)}
                      </p>
                    </div>
                    {h.action === 'amended' && (
                      <div className="overflow-x-auto">
                        {h.changes.length === 0 ? (
                          <p className="px-5 py-3 text-xs text-gray-400">No field changes recorded.</p>
                        ) : (
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="bg-gray-50 text-xs text-gray-500 font-semibold uppercase tracking-wide">
                                <th className="text-left px-5 py-2">Field</th>
                                <th className="text-left px-5 py-2">Previous</th>
                                <th className="text-left px-5 py-2">New</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                              {h.changes.map((c, i) => (
                                <tr key={`${c.field}-${i}`}>
                                  <td className="px-5 py-2 text-gray-700 whitespace-nowrap">{c.label}</td>
                                  <td className="px-5 py-2 text-gray-500 whitespace-pre-wrap break-words max-w-xs">
                                    {c.previous || '—'}
                                  </td>
                                  <td className="px-5 py-2 text-gray-800 whitespace-pre-wrap break-words max-w-xs">
                                    {c.new || '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </>
        ) : null}
      </div>
    </div>
  )
}
