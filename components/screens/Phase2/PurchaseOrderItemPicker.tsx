'use client'

import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, Search, X } from 'lucide-react'

export interface EligiblePoItem {
  id: string
  item_code: string
  item_name: string
  item_category: string
  hsn_code: string
  uom: string
  current_stock: number
  gst_pct: number
}

interface Props {
  open: boolean
  items: EligiblePoItem[]
  groups: string[]
  loading?: boolean
  /** Return an error message to keep the popup open and show it; return null to accept the pick. */
  onSelect: (item: EligiblePoItem) => string | null
  onClose: () => void
}

/** Two-step picker: choose an item group first, then search/select inside it. Eligible items only. */
export function PurchaseOrderItemPicker({ open, items, groups, loading, onSelect, onClose }: Props) {
  const [group, setGroup] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setGroup(null)
    setQuery('')
    setError(null)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const countByGroup = useMemo(() => {
    const map: Record<string, number> = {}
    for (const i of items) map[i.item_category] = (map[i.item_category] ?? 0) + 1
    return map
  }, [items])

  const visible = useMemo(() => {
    if (!group) return []
    const q = query.trim().toLowerCase()
    return items.filter(
      (i) =>
        i.item_category === group &&
        (!q || i.item_code.toLowerCase().includes(q) || i.item_name.toLowerCase().includes(q)),
    )
  }, [items, group, query])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Select item"
        className="flex max-h-[80vh] w-full max-w-2xl flex-col rounded-lg bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-3">
          <div className="flex items-center gap-2">
            {group && (
              <button
                type="button"
                onClick={() => { setGroup(null); setQuery(''); setError(null) }}
                className="rounded p-1 text-gray-500 hover:bg-gray-100"
                aria-label="Back to item groups"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            )}
            <h3 className="text-sm font-semibold text-gray-900">
              {group ? `Select Item — ${group}` : 'Select Item Group'}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 text-gray-400 hover:bg-gray-100" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mx-5 mt-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
        )}

        {!group ? (
          <div className="grid grid-cols-2 gap-3 p-5">
            {groups.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGroup(g)}
                className="rounded-lg border border-gray-200 px-4 py-4 text-left hover:border-blue-400 hover:bg-blue-50"
              >
                <div className="text-sm font-semibold text-gray-900">{g}</div>
                <div className="mt-0.5 text-xs text-gray-500">
                  {loading ? 'Loading…' : `${countByGroup[g] ?? 0} item${(countByGroup[g] ?? 0) === 1 ? '' : 's'}`}
                </div>
              </button>
            ))}
          </div>
        ) : (
          <>
            <div className="px-5 pt-3">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
                <input
                  autoFocus
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by item code or name"
                  className="w-full rounded border border-gray-300 py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
            <div className="mt-3 flex-1 overflow-y-auto px-5 pb-5">
              {visible.length === 0 ? (
                <p className="py-8 text-center text-sm text-gray-500">
                  {(countByGroup[group] ?? 0) === 0
                    ? 'No eligible items in this group.'
                    : 'No items match your search.'}
                </p>
              ) : (
                <ul className="divide-y divide-gray-100 rounded border border-gray-200">
                  {visible.map((i) => (
                    <li key={i.id}>
                      <button
                        type="button"
                        onClick={() => {
                          const err = onSelect(i)
                          if (err) setError(err)
                        }}
                        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-blue-50"
                      >
                        <span className="min-w-0">
                          <span className="block font-mono text-xs font-semibold text-gray-900">{i.item_code}</span>
                          <span className="block truncate text-sm text-gray-700">{i.item_name}</span>
                        </span>
                        <span className="shrink-0 text-xs text-gray-500">
                          Stock {i.current_stock} {i.uom}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
