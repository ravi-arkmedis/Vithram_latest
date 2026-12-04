'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Search, X, ChevronDown } from 'lucide-react'
import { DIRECT_MANUAL_SOURCE } from '@/lib/work-order-header'

const CUSTOMER_SHORTAGE = 'Customer Shortage'
const STOCK_ORDER = 'Stock Order'
const UNRECORDED = 'Source Type not recorded'
const GROUP_ORDER = [CUSTOMER_SHORTAGE, STOCK_ORDER, DIRECT_MANUAL_SOURCE, UNRECORDED]

interface PickerRow {
  id: string
  woNumber: string
  componentCode: string
  componentName: string
  sourceType: string
  group: string
  reference: { label: string; value: string } | null
  searchText: string
}

function buildRows(workOrders: any[], orders: any[]): PickerRow[] {
  return workOrders.map((w: any) => {
    const sourceType: string = w.source_type ?? ''
    const group = GROUP_ORDER.includes(sourceType) && sourceType !== UNRECORDED ? sourceType : UNRECORDED

    // The actual linked OC No. is the same value the Job Order inherits from its parent Work Order.
    let reference: PickerRow['reference'] = null
    let searchableReference = ''
    if (group === CUSTOMER_SHORTAGE) {
      const linkedOrder = orders.find((o: any) => o.id === w.order_id)
      const oc: string = w.customer_order_no || linkedOrder?.order_number || ''
      reference = { label: 'OC No.', value: oc }
      searchableReference = oc
    } else if (group === STOCK_ORDER) {
      // No Stock Need No. is saved on the Work Order, so none can be shown or searched; never invent one.
      reference = { label: 'Stock Need No.', value: '' }
    }

    return {
      id: w.id,
      woNumber: w.wo_number ?? '',
      componentCode: w.component_code ?? '',
      componentName: w.component_name ?? '',
      sourceType: sourceType || '—',
      group,
      reference,
      searchText: [w.wo_number, w.component_code, w.component_name, searchableReference]
        .filter(Boolean)
        .join(' ')
        .toLowerCase(),
    }
  })
}

export function JobOrderWorkOrderPicker({
  workOrders,
  orders,
  value,
  onSelect,
  disabled = false,
}: {
  workOrders: any[]
  orders: any[]
  value: string
  onSelect: (id: string) => void
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const rows = useMemo(() => buildRows(workOrders, orders), [workOrders, orders])
  const selected = rows.find(r => r.id === value)

  const groups = useMemo(() => {
    const term = query.trim().toLowerCase()
    const matching = term ? rows.filter(r => r.searchText.includes(term)) : rows
    return GROUP_ORDER
      .map(name => ({ name, items: matching.filter(r => r.group === name) }))
      .filter(g => g.items.length > 0 || (g.name !== UNRECORDED && !term))
  }, [rows, query])

  useEffect(() => {
    if (!open) return
    searchRef.current?.focus()
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  function close() {
    setOpen(false)
    setQuery('')
    triggerRef.current?.focus()
  }

  function choose(id: string) {
    onSelect(id)
    close()
  }

  const triggerLabel = selected
    ? selected.woNumber
    : value
    ? 'Linked Work Order'
    : ''

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="w-full flex items-center justify-between border border-gray-200 rounded px-2.5 py-1.5 text-xs text-left text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400 disabled:bg-gray-50 disabled:cursor-default"
      >
        <span className={triggerLabel ? '' : 'text-gray-400'}>{triggerLabel || 'Select WO'}</span>
        <ChevronDown className="w-3.5 h-3.5 text-gray-400 shrink-0" aria-hidden="true" />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-16"
          onMouseDown={e => { if (e.target === e.currentTarget) close() }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Select Linked Work Order"
            className="w-full max-w-2xl max-h-[75vh] flex flex-col bg-white rounded-lg shadow-xl border border-gray-200"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
              <div className="text-sm font-semibold text-gray-800">Select Linked Work Order</div>
              <button type="button" onClick={close} aria-label="Close" className="text-gray-400 hover:text-gray-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-4 py-3 border-b border-gray-100">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  ref={searchRef}
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder="Search WO No., Component Code / Name, OC No."
                  aria-label="Search work orders"
                  className="w-full border border-gray-200 rounded pl-8 pr-2.5 py-1.5 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400"
                />
              </div>
            </div>
            <div className="overflow-y-auto flex-1">
              {groups.every(g => g.items.length === 0) && (
                <p className="px-4 py-6 text-xs text-gray-500 text-center">
                  {query.trim() ? 'No Work Order matches your search.' : 'No eligible Work Orders.'}
                </p>
              )}
              {groups.map(group => (
                <div key={group.name}>
                  <div className="sticky top-0 bg-gray-50 border-y border-gray-100 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                    {group.name} ({group.items.length})
                  </div>
                  {group.items.length === 0 ? (
                    <p className="px-4 py-3 text-xs text-gray-400">No Work Orders in this group.</p>
                  ) : (
                    <ul>
                      {group.items.map(r => (
                        <li key={r.id}>
                          <button
                            type="button"
                            onClick={() => choose(r.id)}
                            className={`w-full text-left px-4 py-2.5 border-b border-gray-100 hover:bg-blue-50 focus:bg-blue-50 focus:outline-none ${r.id === value ? 'bg-blue-50' : ''}`}
                          >
                            <div className="text-xs font-semibold text-gray-800">
                              {r.woNumber}
                              <span className="font-normal text-gray-600">
                                {' — '}{r.componentCode}{r.componentCode && r.componentName ? ' / ' : ''}{r.componentName}
                              </span>
                            </div>
                            <div className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] text-gray-500">
                              <span>Source Type: {r.sourceType}</span>
                              {r.reference && (
                                <span>{r.reference.label}: {r.reference.value || '—'}</span>
                              )}
                            </div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
