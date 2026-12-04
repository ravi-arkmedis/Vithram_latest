'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { AlertTriangle, ClipboardList, RefreshCw } from 'lucide-react'
import StoresIssueMaterials from './StoresIssueMaterials'

type RequestRow = {
  wo_id: string
  wo_number: string
  wo_date: string | null
  component_name: string | null
  component_code: string | null
  production_owner: string | null
  priority: string | null
  status: string
}

// A failed read must surface as an error, never as an empty list or zero quantities.
const fetcher = async (url: string) => {
  const res = await fetch(url, { cache: 'no-store' })
  const body = await res.json().catch(() => null)
  if (!res.ok) throw new Error(body?.error || `Request failed (${res.status}).`)
  return body
}

const formatDate = (value: string | null) => {
  if (!value) return '—'
  const d = new Date(value.length <= 10 ? `${value}T00:00:00` : value)
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

const STATUS_STYLE: Record<string, string> = {
  Released: 'bg-blue-100 text-blue-700',
  'Work in Progress': 'bg-amber-100 text-amber-700',
  'On Hold': 'bg-gray-200 text-gray-700',
  Completed: 'bg-green-100 text-green-700',
  Cancelled: 'bg-red-100 text-red-700',
}

const HEADERS = ['WO Number', 'WO Date', 'Component', 'Production Owner', 'Priority', 'Status']

export default function StoresIssueRequestList() {
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const { data, error, isLoading, isValidating, mutate } = useSWR<{ rows: RequestRow[] }>('/api/stores/issue-requests', fetcher)

  const rows = data?.rows ?? []
  const selected = rows.find(r => r.wo_id === selectedId) ?? null

  return (
    <section aria-label="Work Order requests" className="bg-white border-b border-gray-200 shrink-0">
      <div className="flex items-center justify-between px-5 py-2.5">
        <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
          <ClipboardList className="w-4 h-4 text-blue-600" /> Work Order Requests
        </h2>
        <button
          type="button"
          onClick={() => { void mutate() }}
          aria-label="Reload Work Order requests"
          className="p-1.5 hover:bg-gray-100 rounded text-gray-500"
        >
          <RefreshCw className={`w-4 h-4 ${isValidating ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="max-h-56 overflow-auto border-t border-gray-100">
        {error ? (
          <div role="alert" className="flex items-start gap-2 px-5 py-4 text-xs text-red-700 bg-red-50">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Work Order requests could not be loaded.</p>
              <p className="mt-0.5">{error.message}</p>
            </div>
          </div>
        ) : isLoading ? (
          <p className="px-5 py-6 text-xs text-gray-500">Loading Work Order requests...</p>
        ) : rows.length === 0 ? (
          <p className="px-5 py-6 text-xs text-gray-500 text-center">No released Work Orders are waiting for Stores.</p>
        ) : (
          <table className="w-full text-xs border-collapse">
            <thead className="bg-gray-100 sticky top-0 z-10">
              <tr>
                {HEADERS.map(h => (
                  <th key={h} scope="col" className="text-left px-3 py-2 font-semibold text-gray-600 border-b border-gray-200">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(r => {
                const active = r.wo_id === selectedId
                return (
                  <tr
                    key={r.wo_id}
                    onClick={() => setSelectedId(r.wo_id)}
                    aria-selected={active}
                    className={`border-b border-gray-100 cursor-pointer transition-colors ${active ? 'bg-blue-50' : 'hover:bg-gray-50'}`}
                  >
                    <td className="px-3 py-2 font-mono">
                      <button
                        type="button"
                        onClick={e => { e.stopPropagation(); setSelectedId(r.wo_id) }}
                        aria-pressed={active}
                        className="font-mono font-semibold text-blue-700 hover:underline focus:outline-none focus-visible:ring-1 focus-visible:ring-blue-400 rounded"
                      >
                        {r.wo_number}
                      </button>
                    </td>
                    <td className="px-3 py-2 text-gray-600">{formatDate(r.wo_date)}</td>
                    <td className="px-3 py-2">
                      <div className="font-medium text-gray-900">{r.component_name ?? '—'}</div>
                      {r.component_code && <div className="text-gray-400 font-mono">{r.component_code}</div>}
                    </td>
                    <td className="px-3 py-2 text-gray-600">{r.production_owner ?? '—'}</td>
                    <td className="px-3 py-2 text-gray-600">{r.priority ?? '—'}</td>
                    <td className="px-3 py-2">
                      <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-medium ${STATUS_STYLE[r.status] ?? 'bg-gray-100 text-gray-600'}`}>
                        {r.status}
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      {selectedId && (
        <div className="border-t border-gray-200 px-5 py-3" aria-live="polite">
          <h3 className="text-xs font-bold text-gray-800 mb-2">
            Raw Material Lines{selected ? ` — ${selected.wo_number}` : ''}
          </h3>
          <StoresIssueMaterials key={selectedId} woId={selectedId} woNumber={selected?.wo_number ?? null} />
        </div>
      )}
    </section>
  )
}
