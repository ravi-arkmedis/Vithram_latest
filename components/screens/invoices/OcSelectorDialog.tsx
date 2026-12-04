'use client'

import { useMemo, useState } from 'react'
import useSWR from 'swr'
import { Loader2, Search, X } from 'lucide-react'
import { formatDate, jsonFetcher } from './shared'

export interface SelectableOc {
  id: string
  order_number: string
  created_at: string | null
  customer_name: string | null
  itemCount: number
  remainingQty: number
  eligible: boolean
  reason: string
}

interface Props {
  onClose: () => void
  onSelect: (order: SelectableOc) => void
}

export function OcSelectorDialog({ onClose, onSelect }: Props) {
  const [search, setSearch] = useState('')
  const { data, error, isLoading } = useSWR<{ orders: SelectableOc[] }>('/api/invoices/eligible-orders', jsonFetcher, {
    revalidateOnFocus: false,
  })

  const orders = useMemo(() => data?.orders ?? [], [data])
  const filtered = useMemo(() => {
    const tokens = search.trim().toLowerCase().split(/\s+/).filter(Boolean)
    if (tokens.length === 0) return orders
    return orders.filter((o) => {
      const text = `${o.order_number ?? ''} ${o.customer_name ?? ''}`.toLowerCase()
      return tokens.every((t) => text.includes(t))
    })
  }, [orders, search])

  const eligibleCount = orders.filter((o) => o.eligible).length

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-10 px-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div role="dialog" aria-modal="true" aria-label="Select source OC" className="bg-white rounded-xl shadow-2xl w-full max-w-3xl">
        <div className="flex items-start justify-between px-5 py-4 border-b border-gray-200">
          <div>
            <h2 className="text-base font-semibold text-gray-800">Select the OC to invoice</h2>
            <p className="text-xs text-gray-500 mt-0.5">Every Invoice is prepared from a saved OC. Selecting one does not create anything.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-600 p-1">
            <X size={18} />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-gray-100">
          <label htmlFor="oc-selector-search" className="sr-only">Search by OC Number or customer</label>
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              id="oc-selector-search"
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by OC Number or customer..."
              className="w-full border border-gray-300 rounded-lg pl-9 pr-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="max-h-[55vh] overflow-y-auto">
          {isLoading ? (
            <div className="py-14 text-center text-gray-400 text-sm">
              <Loader2 size={20} className="animate-spin mx-auto mb-2" />
              Loading OCs...
            </div>
          ) : error ? (
            <p role="alert" className="m-5 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
              {(error as Error).message}
            </p>
          ) : (
            <>
              {eligibleCount === 0 && (
                <p className="m-5 mb-0 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
                  {orders.length === 0
                    ? 'There are no saved OCs yet. Create an OC first, then prepare its Invoice here.'
                    : 'No OC is available for a new Invoice. Every saved OC has already been fully invoiced, or has no line items. Existing Invoices can still be opened from the Invoice list.'}
                </p>
              )}
              {filtered.length === 0 ? (
                <p className="py-12 text-center text-sm text-gray-400">
                  {orders.length === 0 ? '' : 'No OC matches your search.'}
                </p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-xs text-gray-500 uppercase tracking-wide border-b border-gray-100">
                      <th className="text-left px-5 py-2.5 font-semibold">OC Number</th>
                      <th className="text-left px-3 py-2.5 font-semibold">OC Date</th>
                      <th className="text-left px-3 py-2.5 font-semibold">Customer</th>
                      <th className="px-5 py-2.5" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {filtered.map((o) => (
                      <tr key={o.id} className={o.eligible ? 'hover:bg-gray-50' : 'bg-gray-50/60'}>
                        <td className="px-5 py-3 font-medium text-gray-800 whitespace-nowrap">{o.order_number}</td>
                        <td className="px-3 py-3 text-gray-600 whitespace-nowrap">{formatDate(o.created_at)}</td>
                        <td className="px-3 py-3 text-gray-700 max-w-[240px] truncate">{o.customer_name || '—'}</td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          {o.eligible ? (
                            <button
                              type="button"
                              onClick={() => onSelect(o)}
                              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                            >
                              Select
                            </button>
                          ) : (
                            <span className="inline-flex px-2 py-1 rounded bg-gray-100 text-gray-500 text-xs font-medium">
                              {o.reason || 'Not available'}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
