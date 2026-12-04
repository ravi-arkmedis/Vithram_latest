'use client'

import React, { useRef, useState } from 'react'
import { AlertCircle, Plus, Search, Trash2 } from 'lucide-react'
import { formatQuantity, getUomDecimals, validateQuantity } from '@/lib/inventory/stock-rules'
import { isRawMaterialType, newMaterialRow, type MaterialUiRow } from '@/lib/work-order-materials'

export interface MaterialPickerItem {
  id: string
  item_code: string
  item_name: string
  item_type_name?: string | null
  uom_abbr?: string | null
  uom_name?: string | null
  stock_display?: { available: number | null } | null
}

export type MaterialItemsState = 'loading' | 'ready' | 'error'

const MAX_RESULTS = 6

function RowPicker({ items, onPick }: { items: MaterialPickerItem[]; onPick: (item: MaterialPickerItem) => void }) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const matches = q
    ? items.filter(i => i.item_code?.toLowerCase().includes(q) || i.item_name?.toLowerCase().includes(q))
    : []
  const eligible = matches.filter(i => isRawMaterialType(i.item_type_name))
  const ineligibleCount = matches.length - eligible.length

  return (
    <div>
      <div className="relative">
        <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search Raw Material by Item Code or Item Name"
          aria-label="Search Raw Material by Item Code or Item Name"
          className="w-full border border-gray-200 rounded pl-7 pr-2.5 py-1.5 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400"
        />
      </div>
      {q && (
        <div className="mt-1 border border-gray-200 rounded bg-white">
          {eligible.slice(0, MAX_RESULTS).map(i => (
            <button
              key={i.id}
              type="button"
              onClick={() => onPick(i)}
              className="w-full text-left px-2.5 py-1.5 text-xs hover:bg-blue-50 border-b border-gray-100 last:border-b-0"
            >
              <span className="font-medium text-blue-600">{i.item_code}</span>
              <span className="text-gray-700"> — {i.item_name}</span>
              {(i.uom_abbr || i.uom_name) && <span className="text-gray-400"> ({i.uom_abbr || i.uom_name})</span>}
            </button>
          ))}
          {eligible.length === 0 && (
            <p className="px-2.5 py-1.5 text-[11px] text-gray-500">
              No Raw Material Item matches &ldquo;{query.trim()}&rdquo;.
            </p>
          )}
          {eligible.length > MAX_RESULTS && (
            <p className="px-2.5 py-1 text-[11px] text-gray-400">Showing {MAX_RESULTS} of {eligible.length}. Refine the search to narrow down.</p>
          )}
          {ineligibleCount > 0 && (
            <p className="px-2.5 py-1.5 text-[11px] text-amber-700 bg-amber-50 border-t border-amber-100">
              {ineligibleCount} matching Item{ineligibleCount === 1 ? ' is' : 's are'} not Raw Material and cannot be planned here.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

export function WorkOrderRawMaterials({
  rows,
  onChange,
  readOnly,
  items,
  itemsState,
}: {
  rows: MaterialUiRow[]
  onChange: (rows: MaterialUiRow[]) => void
  readOnly: boolean
  items: MaterialPickerItem[]
  itemsState: MaterialItemsState
}) {
  const [notice, setNotice] = useState<string | null>(null)
  const [highlightKey, setHighlightKey] = useState<string | null>(null)
  const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({})

  function pick(rowKey: string, item: MaterialPickerItem) {
    const existingIdx = rows.findIndex(r => r.inventory_item_id === item.id)
    if (existingIdx >= 0) {
      const existing = rows[existingIdx]
      setNotice(`${item.item_code} is already on row ${existingIdx + 1}. Only one row per Item is allowed — update the Planned Qty on that row instead.`)
      setHighlightKey(existing.key)
      rowRefs.current[existing.key]?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      window.setTimeout(() => setHighlightKey(null), 2500)
      return
    }
    setNotice(null)
    onChange(
      rows.map(r =>
        r.key === rowKey
          ? { ...r, inventory_item_id: item.id, item_code: item.item_code, item_name: item.item_name, uom: item.uom_abbr || item.uom_name || null }
          : r,
      ),
    )
  }

  function availableLabel(row: MaterialUiRow): { text: string; unavailable: boolean } {
    if (!row.inventory_item_id) return { text: '—', unavailable: false }
    if (itemsState === 'loading') return { text: 'Loading…', unavailable: false }
    const found = items.find(i => i.id === row.inventory_item_id)
    const available = found?.stock_display?.available
    if (itemsState === 'error' || !found || available === null || available === undefined) {
      return { text: 'Unavailable', unavailable: true }
    }
    return { text: formatQuantity(available, getUomDecimals(found.uom_abbr, found.uom_name)), unavailable: false }
  }

  function qtyError(row: MaterialUiRow): string | null {
    if (!row.inventory_item_id || row.qtyText.trim() === '') return null
    const found = items.find(i => i.id === row.inventory_item_id)
    const decimals = getUomDecimals(found?.uom_abbr ?? row.uom, found?.uom_name)
    const check = validateQuantity(row.qtyText, decimals, 'Planned Qty', row.uom)
    return check.ok ? null : check.error
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-3 mb-3">
        <p className="text-[11px] text-gray-500 max-w-3xl">
          List the raw materials Production needs for the whole Work Order. Planned Qty is entered manually in each material&apos;s own UOM and does
          not change with Work Order Qty. Available Stock is live from Inventory for information only — it does not reserve material.
        </p>
        {!readOnly && (
          <button
            type="button"
            onClick={() => onChange([...rows, newMaterialRow()])}
            className="flex items-center gap-1 px-3 py-1.5 rounded border border-gray-300 text-xs font-medium text-gray-700 bg-white hover:bg-gray-50 whitespace-nowrap"
          >
            <Plus size={12} /> Add Material
          </button>
        )}
      </div>

      {notice && (
        <div role="alert" className="mb-3 flex items-start gap-2 text-xs rounded border border-amber-200 bg-amber-50 text-amber-800 px-3 py-2">
          <AlertCircle size={13} className="mt-0.5 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {itemsState === 'error' && (
        <div role="alert" className="mb-3 flex items-start gap-2 text-xs rounded border border-red-200 bg-red-50 text-red-700 px-3 py-2">
          <AlertCircle size={13} className="mt-0.5 shrink-0" />
          <span>Inventory could not be loaded, so Available Stock is unavailable. It is not shown as zero.</span>
        </div>
      )}

      {rows.length === 0 ? (
        <div className="text-xs text-gray-400 py-8 text-center border border-dashed border-gray-200 rounded-lg">
          {readOnly
            ? 'No raw materials were planned for this version.'
            : 'No raw materials planned yet. Use Add Material to list the raw materials Production needs for this Work Order.'}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                {['#', 'Item Code', 'Item Name', 'UOM', 'Available Stock', 'Planned Qty'].map(h => (
                  <th key={h} className="px-3 py-2 text-left text-[11px] font-semibold text-gray-600 whitespace-nowrap">
                    {h}
                    {h === 'Available Stock' && <span className="block text-[10px] font-normal text-gray-400">live, read-only</span>}
                    {h === 'Planned Qty' && <span className="block text-[10px] font-normal text-gray-400">whole Work Order</span>}
                  </th>
                ))}
                {!readOnly && <th className="px-3 py-2 w-10"><span className="sr-only">Remove</span></th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => {
                const avail = availableLabel(row)
                const err = qtyError(row)
                return (
                  <tr
                    key={row.key}
                    ref={el => { rowRefs.current[row.key] = el }}
                    className={`border-b border-gray-100 align-top transition-colors ${highlightKey === row.key ? 'bg-amber-50' : 'hover:bg-gray-50'}`}
                  >
                    <td className="px-3 py-2 text-gray-500">{idx + 1}</td>
                    {row.inventory_item_id ? (
                      <>
                        <td className="px-3 py-2 font-medium text-blue-600 whitespace-nowrap">{row.item_code}</td>
                        <td className="px-3 py-2 text-gray-800">{row.item_name}</td>
                      </>
                    ) : (
                      <td className="px-3 py-2 min-w-[280px]" colSpan={2}>
                        {readOnly ? <span className="text-gray-400">No Item selected</span> : <RowPicker items={items} onPick={item => pick(row.key, item)} />}
                      </td>
                    )}
                    <td className="px-3 py-2 text-gray-700">{row.uom || '—'}</td>
                    <td
                      className={`px-3 py-2 whitespace-nowrap ${avail.unavailable ? 'text-red-600' : 'text-gray-700'}`}
                      title="Available = Current Stock − Reserved Stock, from Inventory. Does not reserve material."
                    >
                      {avail.text}
                    </td>
                    <td className="px-3 py-2 w-40">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={row.qtyText}
                        disabled={readOnly}
                        aria-label={`Planned Qty for row ${idx + 1}`}
                        onChange={e => onChange(rows.map(r => (r.key === row.key ? { ...r, qtyText: e.target.value } : r)))}
                        className="w-full border border-gray-200 rounded px-2.5 py-1.5 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400 disabled:bg-gray-50"
                      />
                      {err && <p className="mt-1 text-[11px] text-red-600">{err}</p>}
                    </td>
                    {!readOnly && (
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          onClick={() => { setNotice(null); onChange(rows.filter(r => r.key !== row.key)) }}
                          aria-label={`Remove row ${idx + 1}`}
                          className="p-1.5 rounded text-gray-400 hover:text-red-600 hover:bg-red-50"
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
