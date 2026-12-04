'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import {
  PRODUCTION_GROUPS,
  isEligibleWoComponent,
  productionGroupOf,
  type ProductionGroup,
} from '@/lib/work-order-component'

export interface PickerItem {
  id: string
  item_code: string
  item_name: string
  status?: string | null
  fulfillment_name?: string | null
  category_name?: string | null
  uom_abbr?: string | null
}

interface Props {
  open: boolean
  items: PickerItem[]
  loading?: boolean
  onSelect: (itemId: string) => void
  onClose: () => void
}

export function WorkOrderComponentPicker({ open, items, loading, onSelect, onClose }: Props) {
  const [group, setGroup] = useState<ProductionGroup | null>(null)
  const [search, setSearch] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)

  // Start fresh every time the popup opens.
  useEffect(() => {
    if (open) { setGroup(null); setSearch('') }
  }, [open])

  useEffect(() => {
    if (open && group) searchRef.current?.focus()
  }, [open, group])

  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const matches = useMemo(() => {
    if (!group) return []
    const q = search.trim().toLowerCase()
    return items
      .filter(i => isEligibleWoComponent({ status: i.status, fulfillment_name: i.fulfillment_name }))
      .filter(i => productionGroupOf(i.fulfillment_name) === group)
      .filter(i => !q || i.item_code.toLowerCase().includes(q) || i.item_name.toLowerCase().includes(q))
  }, [items, group, search])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Select Component"
        className="w-full max-w-lg bg-white rounded-lg shadow-xl border border-gray-200 flex flex-col max-h-[80vh]"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
          <h2 className="text-sm font-bold text-gray-900">Select Component</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-600">
            <X size={16} />
          </button>
        </div>

        <div className="px-4 pt-3">
          <p className="text-[11px] text-gray-500 mb-1.5">1. Choose a production group</p>
          <div className="grid grid-cols-2 gap-2">
            {PRODUCTION_GROUPS.map(g => (
              <button
                key={g.key}
                type="button"
                onClick={() => { setGroup(g.key); setSearch('') }}
                aria-pressed={group === g.key}
                className={`px-3 py-2 rounded border text-xs font-medium transition-colors ${
                  group === g.key
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-gray-200 text-gray-700 hover:bg-gray-50'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
        </div>

        <div className="px-4 pt-3 pb-2">
          <p className="text-[11px] text-gray-500 mb-1.5">2. Search by Item Code or Item Name</p>
          <div className="relative">
            <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              ref={searchRef}
              value={search}
              onChange={e => setSearch(e.target.value)}
              disabled={!group}
              placeholder={group ? 'Item Code or Item Name' : 'Choose a production group first'}
              className="w-full border border-gray-200 rounded pl-7 pr-2.5 py-1.5 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400 disabled:bg-gray-50"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 pb-4 min-h-[140px]">
          {!group ? (
            <p className="text-xs text-gray-400 py-6 text-center">Choose a production group to see eligible Items.</p>
          ) : loading ? (
            <p className="text-xs text-gray-400 py-6 text-center">Loading Items…</p>
          ) : matches.length === 0 ? (
            <p className="text-xs text-gray-400 py-6 text-center">No eligible Active Items match.</p>
          ) : (
            <ul className="border border-gray-200 rounded divide-y divide-gray-100">
              {matches.map(i => (
                <li key={i.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(i.id)}
                    className="w-full text-left px-3 py-2 hover:bg-blue-50 transition-colors"
                  >
                    <span className="block text-xs font-semibold text-gray-800">{i.item_code}</span>
                    <span className="block text-[11px] text-gray-500">
                      {i.item_name}
                      {i.category_name ? ` · ${i.category_name}` : ''}
                      {i.uom_abbr ? ` · ${i.uom_abbr}` : ''}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
