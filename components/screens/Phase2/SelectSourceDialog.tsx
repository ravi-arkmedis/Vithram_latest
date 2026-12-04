'use client'

import React, { useEffect } from 'react'
import useSWR from 'swr'
import { AlertTriangle, X } from 'lucide-react'

export interface IssueSource {
  stock_source_id: string
  grn_number: string | null
  receipt_date: string | null
  supplier_name: string | null
  heat_no: string
  current_qty: number
  reserved_qty: number
  available_qty: number
  uom: string | null
  is_current?: boolean
}

export interface IssueLineTarget {
  inventory_item_id: string
  item_code: string | null
  item_name: string | null
  planned_qty: number
  uom: string | null
}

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

const formatQty = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 3 })

interface Props {
  woId: string
  line: IssueLineTarget
  selectedSourceId: string | null
  onSelect: (source: IssueSource) => void
  onClose: () => void
  // Correct Issue reuses this popup with its own read-only source list and the issued quantity label.
  sourcesUrl?: string
  qtyLabel?: string
}

// Opening, browsing or closing this window changes nothing: choosing a row only sets the pending choice on the screen.
export default function SelectSourceDialog({ woId, line, selectedSourceId, onSelect, onClose, sourcesUrl, qtyLabel = 'Planned Qty' }: Props) {
  const { data, error, isLoading } = useSWR<{ planned_qty: number; uom: string; sources: IssueSource[] }>(
    sourcesUrl ?? `/api/stores/issue-requests/${woId}/sources?inventory_item_id=${line.inventory_item_id}`,
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 0 },
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const sources = data?.sources ?? []

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="select-source-title" className="w-full max-w-4xl bg-white rounded-lg shadow-xl flex flex-col max-h-[85vh]">
        <div className="flex items-start justify-between gap-3 px-5 py-3 border-b border-gray-200">
          <div>
            <h2 id="select-source-title" className="text-sm font-bold text-gray-900">Select Source</h2>
            <p className="text-xs text-gray-600 mt-0.5">
              <span className="font-mono">{line.item_code ?? '—'}</span> — {line.item_name ?? '—'} · {qtyLabel}{' '}
              <span className="font-semibold text-gray-900">{formatQty(line.planned_qty)} {line.uom ?? ''}</span>
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 rounded hover:bg-gray-100 text-gray-500">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-auto px-5 py-3">
          {error ? (
            <div role="alert" className="flex items-start gap-2 text-xs text-red-700 bg-red-50 rounded px-3 py-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Sources could not be loaded. {error.message}</span>
            </div>
          ) : isLoading || !data ? (
            <p className="text-xs text-gray-500 py-4">Loading sources...</p>
          ) : sources.length === 0 ? (
            <p className="text-xs text-gray-600 py-6 text-center">
              No eligible source is available for this material. A source must be a Quality-approved Heat received into stock, in {line.uom ?? 'the planned UOM'}, with enough free quantity to cover the full Planned Qty.
            </p>
          ) : (
            <table className="w-full text-xs border-collapse">
              <thead className="bg-gray-100 sticky top-0">
                <tr>
                  {['GRN Number', 'Receipt Date', 'Supplier', 'Heat Number', 'Available Qty', 'UOM'].map(h => (
                    <th key={h} scope="col" className="text-left px-3 py-2 font-semibold text-gray-600 border-b border-gray-200">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sources.map(s => {
                  const active = s.stock_source_id === selectedSourceId
                  return (
                    <tr
                      key={s.stock_source_id}
                      tabIndex={0}
                      aria-selected={active}
                      onClick={() => onSelect(s)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          onSelect(s)
                        }
                      }}
                      className={`border-b border-gray-100 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-400 ${active ? 'bg-blue-50' : 'hover:bg-gray-50'}`}
                    >
                      <td className="px-3 py-2 font-mono text-gray-700">{s.grn_number ?? '—'}</td>
                      <td className="px-3 py-2 text-gray-600">{formatDate(s.receipt_date)}</td>
                      <td className="px-3 py-2 text-gray-700">{s.supplier_name ?? '—'}</td>
                      <td className="px-3 py-2 font-mono font-medium text-gray-900">
                        {s.heat_no}
                        {s.is_current ? (
                          <span className="ml-2 px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-600 text-[10px] font-sans font-semibold">Current source</span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 font-semibold text-gray-900">{formatQty(s.available_qty)}</td>
                      <td className="px-3 py-2 text-gray-600">{s.uom ?? '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
