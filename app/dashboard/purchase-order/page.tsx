'use client'

import Link from 'next/link'
import useSWR from 'swr'
import { Plus, RefreshCw, ShoppingCart, Search, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Eye, ChevronDown, Loader2 } from 'lucide-react'
import { useState } from 'react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

const STATUS_COLORS: Record<string, string> = {
  Draft:               'bg-gray-100 text-gray-600',
  Planned:             'bg-blue-100 text-blue-700',
  Released:            'bg-indigo-100 text-indigo-700',
  'Partially Received':'bg-orange-100 text-orange-700',
  Received:            'bg-green-100 text-green-700',
  Cancelled:           'bg-red-100 text-red-700',
  'On Hold':           'bg-yellow-100 text-yellow-700',
}

const PAGE_SIZE = 15

// Manual/direct POs keep their items in line_items and have no header component, so fall back to them.
function getComponentDisplay(po: any): { name: string; code: string; extra: number } {
  const headerName = typeof po.component_name === 'string' ? po.component_name.trim() : ''
  const lines: any[] = Array.isArray(po.line_items)
    ? po.line_items.filter((l: any) => l && (l.item_description || l.item_code))
    : []
  if (headerName) return { name: headerName, code: po.component_code ?? '', extra: 0 }
  if (lines.length === 0) return { name: '', code: po.component_code ?? '', extra: 0 }
  const first = lines[0]
  return { name: first.item_description || first.item_code, code: first.item_code ?? '', extra: lines.length - 1 }
}

// Line-item POs save header po_qty as 0, so show the sum of line quantities when the header has none.
function getPoQtyDisplay(po: any): number | null {
  const headerQty = Number(po.po_qty)
  if (headerQty > 0) return headerQty
  const lines: any[] = Array.isArray(po.line_items) ? po.line_items : []
  const lineTotal = lines.reduce((sum, l) => sum + (Number(l?.po_qty) || 0), 0)
  if (lineTotal > 0) return Number(lineTotal.toFixed(3))
  return po.po_qty == null ? null : headerQty
}

export default function PurchaseOrderPage() {
  const [search,      setSearch]      = useState('')
  const [applied,     setApplied]     = useState('')
  const [status,      setStatus]      = useState('all')
  const [delivery,    setDelivery]    = useState('all')
  const [page,        setPage]        = useState(1)
  const [updatingId,  setUpdatingId]  = useState<string | null>(null)

  // Status is never picked manually; the only list-level transition is releasing a legacy Planned PO.
  async function handleReleasePlanned(poId: string) {
    setUpdatingId(poId)
    try {
      const res = await fetch(`/api/purchase-orders/${poId}/release`, { method: 'POST' })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        alert(err.error || 'Failed to release purchase order')
      }
      mutate()
    } finally {
      setUpdatingId(null)
    }
  }

  const params = new URLSearchParams()
  if (applied)            params.set('search', applied)
  if (status !== 'all')   params.set('status', status)
  if (delivery !== 'all') params.set('delivery_status', delivery)
  params.set('page', String(page))
  params.set('page_size', String(PAGE_SIZE))

  const { data, isLoading, mutate } = useSWR(`/api/purchase-orders?${params.toString()}`, fetcher, { keepPreviousData: true })

  const rows  = (data?.purchaseOrders ?? []) as any[]
  const total = data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-gray-800">Purchase Orders</h1>
          <p className="text-xs text-gray-500 mt-0.5">Create and manage purchase orders for components and items</p>
        </div>
        <Link href="/dashboard/purchase-order/create" className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors">
          <Plus size={15} /> Create Purchase Order
        </Link>
      </div>

      <div className="px-6 py-5 space-y-5">
        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Total POs',   value: total,                                          color: 'text-blue-600',   bg: 'bg-blue-50'  },
            { label: 'Planned',     value: rows.filter(r => r.status === 'Planned').length,color: 'text-orange-500', bg: 'bg-orange-50'},
            { label: 'Received',    value: rows.filter(r => r.status === 'Received').length,color: 'text-green-600', bg: 'bg-green-50' },
            { label: 'On Hold',     value: rows.filter(r => ['On Hold','Cancelled'].includes(r.status)).length, color: 'text-red-500', bg: 'bg-red-50' },
          ].map(c => (
            <div key={c.label} className="bg-white border border-gray-200 rounded-xl p-4 flex items-center gap-4">
              <div className={`w-10 h-10 rounded-full ${c.bg} ${c.color} flex items-center justify-center shrink-0`}>
                <ShoppingCart size={20} />
              </div>
              <div>
                <p className={`text-2xl font-bold ${c.color}`}>{c.value}</p>
                <p className="text-xs text-gray-500">{c.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 flex flex-wrap gap-3 items-end">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-gray-600">Status</label>
            <select value={status} onChange={e => { setStatus(e.target.value); setPage(1) }} className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white">
              <option value="all">All Status</option>
              {Object.keys(STATUS_COLORS).map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-gray-600">Delivery Status</label>
            <select value={delivery} onChange={e => { setDelivery(e.target.value); setPage(1) }} className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white">
              <option value="all">All Delivery Status</option>
              <option>Not Received</option>
              <option>Partially Received</option>
              <option>Fully Received</option>
            </select>
          </div>
          <div className="flex flex-col gap-1 flex-1 min-w-48">
            <label className="text-xs font-medium text-gray-600">Search</label>
            <input value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => e.key === 'Enter' && (setApplied(search), setPage(1))} placeholder="PO Number / Component / Supplier..." className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
          <button onClick={() => { setApplied(search); setPage(1) }} className="flex items-center gap-1.5 bg-blue-600 text-white text-sm font-medium px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors">
            <Search size={14} /> Search
          </button>
          <button onClick={() => { setSearch(''); setApplied(''); setStatus('all'); setDelivery('all'); setPage(1) }} className="flex items-center gap-1.5 border border-gray-300 text-gray-600 text-sm px-4 py-2 rounded-lg hover:bg-gray-50 transition-colors">
            <RefreshCw size={14} /> Reset
          </button>
        </div>

        {/* Table */}
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100">
            <p className="text-sm font-semibold text-gray-700">
              Purchase Orders
              <span className="ml-2 text-xs font-normal text-gray-400">
                Showing {rows.length > 0 ? (page-1)*PAGE_SIZE+1 : 0}–{Math.min(page*PAGE_SIZE, total)} of {total}
              </span>
            </p>
            <button onClick={() => mutate()} className="text-gray-400 hover:text-gray-600"><RefreshCw size={14} /></button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100 text-xs text-gray-500 font-semibold uppercase tracking-wide">
                  <th className="text-left px-4 py-3 whitespace-nowrap">PO Number</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">PO Date</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Component</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Supplier</th>
                  <th className="text-right px-4 py-3 whitespace-nowrap">PO Qty</th>
                  <th className="text-right px-4 py-3 whitespace-nowrap">Total Amount</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Expected Delivery</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Priority</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Status</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Delivery Status</th>
                  <th className="text-center px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {isLoading ? (
                  <tr><td colSpan={11} className="text-center py-16 text-gray-400"><RefreshCw size={20} className="animate-spin mx-auto mb-2" />Loading...</td></tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="text-center py-16">
                      <ShoppingCart size={32} className="mx-auto text-gray-300 mb-3" />
                      <p className="text-sm text-gray-400 font-medium">No purchase orders found</p>
                      <Link href="/dashboard/purchase-order/create" className="inline-flex items-center gap-1.5 mt-4 bg-blue-600 text-white text-xs font-medium px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"><Plus size={13} /> Create Purchase Order</Link>
                    </td>
                  </tr>
                ) : rows.map((po: any) => {
                  const isArchived = po.row_kind === 'archived'
                  const isAmendmentDraft = po.row_kind === 'amendment_draft'
                  const component = getComponentDisplay(po)
                  return (
                  <tr key={po.row_key ?? po.id} className={`transition-colors ${isArchived ? 'bg-gray-50/60 hover:bg-gray-100/60' : 'hover:bg-gray-50'}`}>
                    <td className="px-4 py-3 font-medium text-blue-600 whitespace-nowrap">{po.po_number || '—'}</td>
                    <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap">{po.po_date ? new Date(po.po_date).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}) : '—'}</td>
                    <td className="px-4 py-3 min-w-[160px] max-w-[240px]">
                      <p className="font-medium text-gray-800 truncate" title={component.name}>{component.name || '—'}</p>
                      {(component.code || component.extra > 0) && (
                        <p className="text-xs text-gray-500 truncate">
                          {component.code}{component.extra > 0 ? `${component.code ? ' · ' : ''}+${component.extra} more` : ''}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-gray-700 max-w-[140px] truncate">{po.supplier_name || '—'}</td>
                    <td className="px-4 py-3 text-right text-gray-700 font-medium">{getPoQtyDisplay(po) ?? '—'}</td>
                    <td className="px-4 py-3 text-right font-semibold text-gray-800">₹ {Number(po.total_po_amount || 0).toLocaleString('en-IN',{minimumFractionDigits:2})}</td>
                    <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap">{po.expected_delivery_date ? new Date(po.expected_delivery_date).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}) : '—'}</td>
                    <td className="px-4 py-3"><span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${po.priority === 'High' ? 'bg-red-100 text-red-700' : po.priority === 'Medium' ? 'bg-orange-100 text-orange-700' : 'bg-green-100 text-green-700'}`}>{po.priority}</span></td>
                    <td className="px-4 py-3">
                      {updatingId === po.id && po.row_kind === 'active' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs text-gray-500 bg-gray-100">
                          <Loader2 size={11} className="animate-spin" /> Updating…
                        </span>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${STATUS_COLORS[po.status] ?? 'bg-gray-100 text-gray-600'}`}>{po.status}</span>
                          {isAmendmentDraft ? (
                            <span className="text-[10px] text-blue-600 font-medium whitespace-nowrap">Amd {po.amendment_no} draft</span>
                          ) : isArchived ? (
                            <span className="text-[10px] text-gray-500 whitespace-nowrap">Amd {po.amendment_no} · Superseded</span>
                          ) : Number(po.amendment_no ?? 0) > 0 ? (
                            <span className="text-[10px] text-gray-400 whitespace-nowrap">Amd {po.amendment_no}</span>
                          ) : null}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {po.row_kind === 'active' && po.delivery_status ? (
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                          po.delivery_status === 'Fully Received' ? 'bg-green-100 text-green-700'
                          : po.delivery_status === 'Partially Received' ? 'bg-amber-100 text-amber-700'
                          : 'bg-gray-100 text-gray-600'}`}>{po.delivery_status}</span>
                      ) : <span className="text-gray-300">—</span>}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <div className="inline-flex items-center gap-1.5">
                        {isAmendmentDraft ? (
                          <Link href={`/dashboard/purchase-order/create?id=${po.id}&mode=amend`} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-blue-200 text-xs text-blue-600 hover:bg-blue-50 transition-colors whitespace-nowrap">Resume Amendment Draft</Link>
                        ) : isArchived ? (
                          <Link href={`/dashboard/purchase-order/create?id=${po.id}&version=${po.amendment_no}`} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-gray-200 text-xs text-gray-600 hover:bg-gray-100 transition-colors whitespace-nowrap"><Eye size={12} /> View Only</Link>
                        ) : po.status === 'Draft' ? (
                          <Link href={`/dashboard/purchase-order/create?id=${po.id}`} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-blue-200 text-xs text-blue-600 hover:bg-blue-50 transition-colors whitespace-nowrap">Resume Draft</Link>
                        ) : (
                          <Link href={`/dashboard/purchase-order/create?id=${po.id}`} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-gray-200 text-xs text-gray-600 hover:bg-gray-100 transition-colors"><Eye size={12} /> View</Link>
                        )}
                        {po.status === 'Planned' && !isAmendmentDraft && !isArchived && (
                          <button onClick={() => handleReleasePlanned(po.id)} disabled={updatingId === po.id} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-indigo-200 text-xs text-indigo-600 hover:bg-indigo-50 disabled:opacity-50 transition-colors">Release</button>
                        )}
                      </div>
                    </td>
                  </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-between px-5 py-3 border-t border-gray-100 bg-gray-50">
              <p className="text-xs text-gray-500">Page {page} of {totalPages} · {total} records</p>
              <div className="flex items-center gap-1">
                <button onClick={() => setPage(1)}           disabled={page===1}          className="p-1.5 rounded hover:bg-gray-200 disabled:opacity-30 transition-colors"><ChevronsLeft  size={14}/></button>
                <button onClick={() => setPage(p => p-1)}   disabled={page===1}          className="p-1.5 rounded hover:bg-gray-200 disabled:opacity-30 transition-colors"><ChevronLeft   size={14}/></button>
                <button onClick={() => setPage(p => p+1)}   disabled={page===totalPages} className="p-1.5 rounded hover:bg-gray-200 disabled:opacity-30 transition-colors"><ChevronRight  size={14}/></button>
                <button onClick={() => setPage(totalPages)} disabled={page===totalPages} className="p-1.5 rounded hover:bg-gray-200 disabled:opacity-30 transition-colors"><ChevronsRight size={14}/></button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
