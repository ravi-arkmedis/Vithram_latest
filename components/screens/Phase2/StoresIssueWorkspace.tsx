'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import {
  Warehouse, ArrowUp, ArrowDown, Package, AlertTriangle,
  RefreshCw, Search, BarChart3, List, PackageCheck,
} from 'lucide-react'
import StoresHandoverPanel, { ConfirmHandoverModal } from './StoresHandoverPanel'
import StoresIssueRequestList from './StoresIssueRequestList'

const fetcher = (url: string) => fetch(url).then(r => r.json())

type StockItem = {
  id: string
  item_code: string
  item_name: string
  item_category: string | null
  uom: string
  current_stock: number
  min_stock: number | null
  max_stock: number | null
  stock_status: string
}

type Transaction = {
  id: string
  transaction_type: string
  item_code: string | null
  item_name: string | null
  uom: string | null
  qty_change: number
  stock_before: number
  stock_after: number
  source_type: string | null
  source_reference_no: string | null
  wo_number: string | null
  store_location: string | null
  transaction_date: string
  created_at: string
}

const STOCK_STATUS_COLORS: Record<string, string> = {
  'Out of Stock': 'bg-red-100 text-red-700',
  'Below Min':    'bg-amber-100 text-amber-700',
  'Normal':       'bg-green-100 text-green-700',
  'Above Max':    'bg-blue-100 text-blue-700',
}

const TXN_TYPE_COLORS: Record<string, string> = {
  'GRN_RECEIPT':    'bg-green-100 text-green-700',
  'QC_ACCEPTED':    'bg-green-100 text-green-700',
  'WO_ISSUE':       'bg-red-100 text-red-700',
  'JO_ISSUE':       'bg-red-100 text-red-700',
  'ASSEMBLY_ISSUE': 'bg-amber-100 text-amber-700',
  'WO_RETURN':      'bg-blue-100 text-blue-700',
  'JO_RETURN':      'bg-blue-100 text-blue-700',
  'SCRAP':          'bg-gray-100 text-gray-600',
  'Manual':         'bg-purple-100 text-purple-700',
}

// Manual adjustment modal
function AdjustModal({
  item,
  onClose,
  onSave,
}: {
  item: StockItem
  onClose: () => void
  onSave: (qty: number, type: string, remarks: string) => Promise<void>
}) {
  const [adjType, setAdjType]   = useState<'in' | 'out'>('in')
  const [qty, setQty]           = useState('')
  const [remarks, setRemarks]   = useState('')
  const [saving, setSaving]     = useState(false)

  const handleSave = async () => {
    if (!qty) return
    setSaving(true)
    try {
      await onSave(adjType === 'out' ? -Math.abs(Number(qty)) : Math.abs(Number(qty)), 'Manual', remarks)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-5">
        <h3 className="text-sm font-bold text-gray-900 mb-1">Manual Stock Adjustment</h3>
        <p className="text-xs text-gray-500 mb-4">{item.item_code} — {item.item_name} (Current: {item.current_stock} {item.uom})</p>
        <div className="space-y-3">
          <div className="flex gap-2">
            {['in', 'out'].map(t => (
              <button
                key={t}
                onClick={() => setAdjType(t as 'in' | 'out')}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded text-xs font-medium border transition-colors ${adjType === t ? (t === 'in' ? 'bg-green-600 text-white border-green-600' : 'bg-red-500 text-white border-red-500') : 'border-gray-300 text-gray-600 hover:bg-gray-50'}`}
              >
                {t === 'in' ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />}
                Stock {t === 'in' ? 'In' : 'Out'}
              </button>
            ))}
          </div>
          <div>
            <label className="text-xs font-medium text-gray-700">Quantity ({item.uom})</label>
            <input type="number" value={qty} onChange={e => setQty(e.target.value)} min="0"
              className="mt-1 w-full border border-gray-300 rounded text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-blue-400" />
          </div>
          <div>
            <label className="text-xs font-medium text-gray-700">Remarks</label>
            <textarea value={remarks} onChange={e => setRemarks(e.target.value)} rows={2}
              className="mt-1 w-full border border-gray-300 rounded text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-blue-400" />
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-5">
          <button onClick={onClose} className="px-4 py-2 text-sm border border-gray-300 rounded hover:bg-gray-50">Cancel</button>
          <button onClick={handleSave} disabled={!qty || saving}
            className={`px-4 py-2 text-sm rounded text-white disabled:opacity-40 ${adjType === 'in' ? 'bg-green-600 hover:bg-green-700' : 'bg-red-500 hover:bg-red-600'}`}>
            {saving ? 'Saving...' : 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function StoresIssueWorkspace() {
  const [view, setView]         = useState<'stock' | 'transactions' | 'handover'>('stock')
  const [search, setSearch]     = useState('')
  const [page, setPage]         = useState(1)
  const [adjustItem, setAdjustItem] = useState<StockItem | null>(null)
  const [handoverItem, setHandoverItem] = useState<StockItem | null>(null)

  const stockParams = new URLSearchParams({ view: 'stock', search, page: String(page) })
  const txnParams   = new URLSearchParams({ view: 'transactions', search, page: String(page) })

  const { data: stockData, mutate: mutateStock } = useSWR(
    view === 'stock' ? `/api/stores?${stockParams}` : null, fetcher, { refreshInterval: 30000 })
  const { data: txnData } = useSWR(
    view === 'transactions' ? `/api/stores?${txnParams}` : null, fetcher, { refreshInterval: 30000 })

  const items: StockItem[]       = stockData?.items       ?? []
  const transactions: Transaction[] = txnData?.transactions ?? []
  const kpis                     = stockData?.kpis        ?? {}
  const totalTxns                = txnData?.total         ?? 0
  const totalStock               = stockData?.total       ?? 0
  const pageSize                 = 30

  const handleAdjust = async (item: StockItem, qty: number, type: string, remarks: string) => {
    await fetch('/api/stores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inventory_item_id: item.id,
        item_code:         item.item_code,
        item_name:         item.item_name,
        uom:               item.uom,
        qty_change:        qty,
        transaction_type:  type,
        source_type:       'Manual',
        store_location:    'RM Stores',
        remarks,
      }),
    })
    await mutateStock()
    setAdjustItem(null)
  }

  return (
    <div className="flex flex-col h-full min-h-0 bg-gray-50 overflow-auto">

      <StoresIssueRequestList />

      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-5 py-3">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h1 className="text-base font-bold text-gray-900 flex items-center gap-2">
              <Warehouse className="w-4 h-4 text-blue-600" /> Stores &amp; Inventory
            </h1>
            <p className="text-[11px] text-gray-500 mt-0.5">Live stock levels &bull; Stock movements &bull; Manual adjustments</p>
          </div>
          <button onClick={() => { mutateStock() }} className="p-1.5 hover:bg-gray-100 rounded text-gray-500">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>

        {/* KPI strip */}
        <div className="flex gap-3 mb-3">
          {[
            { label: 'Total Items',   value: kpis.total_items  ?? '—', color: 'text-gray-700',  bg: 'bg-gray-50' },
            { label: 'Out of Stock',  value: kpis.out_of_stock ?? '—', color: 'text-red-600',   bg: 'bg-red-50' },
            { label: 'Below Min',     value: kpis.below_min    ?? '—', color: 'text-amber-600', bg: 'bg-amber-50' },
            { label: 'Normal',        value: kpis.normal       ?? '—', color: 'text-green-600', bg: 'bg-green-50' },
          ].map(k => (
            <div key={k.label} className={`flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-200 ${k.bg}`}>
              <span className={`text-lg font-bold ${k.color}`}>{k.value}</span>
              <span className="text-[11px] text-gray-500">{k.label}</span>
            </div>
          ))}
        </div>

        {/* View toggle + search */}
        <div className="flex items-center gap-3">
          {/* Stock Levels and Handover & Returns tabs hidden (wrapper div start)
          <div className="flex rounded border border-gray-300 overflow-hidden">
          */}
            {/* Stock Levels tab hidden
            <button
              onClick={() => { setView('stock'); setPage(1) }}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors ${view === 'stock' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-50'}`}
            >
              <BarChart3 className="w-3.5 h-3.5" /> Stock Levels
            </button>
            */}
            {/* Transactions tab hidden
            <button
              onClick={() => { setView('transactions'); setPage(1) }}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors ${view === 'transactions' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-50'}`}
            >
              <List className="w-3.5 h-3.5" /> Transactions
            </button>
            */}
            {/* Handover & Returns tab hidden
            <button
              onClick={() => { setView('handover'); setPage(1) }}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors ${view === 'handover' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-50'}`}
            >
              <PackageCheck className="w-3.5 h-3.5" /> Handover &amp; Returns
            </button>
            */}
          {/* Tabs wrapper div end hidden
          </div>
          */}
          <div className="relative flex-1 max-w-xs">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
            <input
              value={search}
              onChange={e => { setSearch(e.target.value); setPage(1) }}
              placeholder="Search item code or name..."
              className="w-full border border-gray-300 rounded text-xs pl-8 pr-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-blue-400"
            />
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto">
        {view === 'handover' ? (
          <StoresHandoverPanel search={search} onStockChanged={() => { mutateStock() }} />
        ) : view === 'stock' ? (
          <table className="w-full text-xs border-collapse">
            <thead className="bg-gray-100 sticky top-0 z-10">
              <tr>
                {['Item Code', 'Item Name', 'Category', 'Current Stock', 'Min', 'Max', 'Status' /* , 'Actions' */].map(h => (
                  <th key={h} className="text-left px-3 py-2 font-semibold text-gray-600 border-b border-gray-200">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-center py-12 text-gray-400">
                    <Package className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    <p>No items found</p>
                  </td>
                </tr>
              )}
              {items.map(item => (
                <tr key={item.id} className="border-b border-gray-100 hover:bg-blue-50 transition-colors">
                  <td className="px-3 py-2 font-mono text-gray-600">{item.item_code}</td>
                  <td className="px-3 py-2 font-medium text-gray-900">{item.item_name}</td>
                  <td className="px-3 py-2 text-gray-500">{item.item_category ?? '—'}</td>
                  <td className="px-3 py-2 font-bold text-gray-900">{item.current_stock} <span className="font-normal text-gray-400">{item.uom}</span></td>
                  <td className="px-3 py-2 text-gray-500">{item.min_stock ?? '—'}</td>
                  <td className="px-3 py-2 text-gray-500">{item.max_stock ?? '—'}</td>
                  <td className="px-3 py-2">
                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-medium ${STOCK_STATUS_COLORS[item.stock_status] ?? 'bg-gray-100 text-gray-600'}`}>
                      {item.stock_status}
                    </span>
                  </td>
                  {/* Actions column hidden
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => setAdjustItem(item)}
                        className="px-2 py-0.5 text-[10px] font-medium border border-blue-400 text-blue-600 rounded hover:bg-blue-50 transition-colors"
                      >
                        Adjust
                      </button>
                      <button
                        onClick={() => setHandoverItem(item)}
                        className="px-2 py-0.5 text-[10px] font-medium border border-green-500 text-green-700 rounded hover:bg-green-50 transition-colors"
                      >
                        Handover
                      </button>
                    </div>
                  </td>
                  */}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-xs border-collapse">
            <thead className="bg-gray-100 sticky top-0 z-10">
              <tr>
                {['Date', 'Type', 'Item', 'Qty Change', 'Stock Before', 'Stock After', 'Source', 'Location'].map(h => (
                  <th key={h} className="text-left px-3 py-2 font-semibold text-gray-600 border-b border-gray-200">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {transactions.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-center py-12 text-gray-400">No transactions yet.</td>
                </tr>
              )}
              {transactions.map(t => (
                <tr key={t.id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="px-3 py-2 text-gray-500">{t.transaction_date}</td>
                  <td className="px-3 py-2">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${TXN_TYPE_COLORS[t.transaction_type] ?? 'bg-gray-100 text-gray-600'}`}>
                      {t.transaction_type}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <div className="font-medium text-gray-900">{t.item_name}</div>
                    <div className="text-gray-400 font-mono">{t.item_code}</div>
                  </td>
                  <td className={`px-3 py-2 font-bold ${t.qty_change > 0 ? 'text-green-600' : 'text-red-600'}`}>
                    {t.qty_change > 0 ? '+' : ''}{t.qty_change} {t.uom}
                  </td>
                  <td className="px-3 py-2 text-gray-500">{t.stock_before}</td>
                  <td className="px-3 py-2 font-medium text-gray-900">{t.stock_after}</td>
                  <td className="px-3 py-2 text-gray-500">{t.source_reference_no ?? t.source_type ?? '—'}</td>
                  <td className="px-3 py-2 text-gray-500">{t.store_location ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination */}
      <div className={`bg-white border-t border-gray-200 px-4 py-2 items-center justify-between ${view === 'handover' ? 'hidden' : 'flex'}`}>
        <span className="text-xs text-gray-500">
          {view === 'stock'
            ? `Showing ${items.length} of ${totalStock} items`
            : `Showing ${transactions.length} of ${totalTxns} transactions`}
        </span>
        <div className="flex gap-1.5">
          <button
            disabled={page === 1}
            onClick={() => setPage(p => p - 1)}
            className="px-2 py-1 text-xs border border-gray-300 rounded disabled:opacity-40 hover:bg-gray-50"
          >Prev</button>
          <span className="px-2 py-1 text-xs text-gray-600">Page {page}</span>
          <button
            disabled={view === 'stock' ? items.length < pageSize : transactions.length < pageSize}
            onClick={() => setPage(p => p + 1)}
            className="px-2 py-1 text-xs border border-gray-300 rounded disabled:opacity-40 hover:bg-gray-50"
          >Next</button>
        </div>
      </div>

      {handoverItem && (
        <ConfirmHandoverModal
          item={handoverItem}
          onClose={() => setHandoverItem(null)}
          onDone={async () => {
            setHandoverItem(null)
            await mutateStock()
            setView('handover')
          }}
        />
      )}

      {/* Adjust modal */}
      {adjustItem && (
        <AdjustModal
          item={adjustItem}
          onClose={() => setAdjustItem(null)}
          onSave={(qty, type, remarks) => handleAdjust(adjustItem, qty, type, remarks)}
        />
      )}
    </div>
  )
}
