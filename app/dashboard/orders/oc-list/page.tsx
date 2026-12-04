'use client'

import Link from 'next/link'
import useSWR from 'swr'
import { Fragment, useCallback, useMemo, useState } from 'react'
import {
  RefreshCw,
  FileSpreadsheet,
  Search,
  Eye,
  FileText,
  FilePenLine,
  History,
  ChevronRight,
  ChevronDown,
  Download,
  Loader2,
  Receipt,
  X,
  PackageCheck,
  Layers,
} from 'lucide-react'
import { OcDocumentSheet } from '@/components/screens/oc-list/OcDocumentSheet'
import { OcPdfCapture } from '@/components/screens/oc-list/OcPdfCapture'
import { exportOcToExcel } from '@/components/screens/oc-list/exportOcToExcel'
import { CreateInvoiceFlow } from '@/components/screens/invoices/CreateInvoiceFlow'
import {
  formatDate,
  lineText,
  matchedFieldLabels,
  money,
  ocGrandTotal,
  stageLabel,
  statusLabel,
  versionMatches,
  type OcOrder,
} from '@/components/screens/oc-list/ocListHelpers'

const fetcher = (url: string) =>
  fetch(url).then(async (r) => {
    const body = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(body?.error || 'Failed to load OCs')
    return body
  })

interface OcGroup {
  key: string
  latest: OcOrder
  earlier: OcOrder[]
}

interface Filters {
  status: string
  stage: string
  customer: string
  from: string
  to: string
  amendment: 'all' | 'amended' | 'original'
  minAmount: string
  maxAmount: string
}

const EMPTY_FILTERS: Filters = {
  status: '',
  stage: '',
  customer: '',
  from: '',
  to: '',
  amendment: 'all',
  minAmount: '',
  maxAmount: '',
}

const STATUS_STYLES: Record<string, string> = {
  completed: 'bg-green-100 text-green-700',
  on_hold: 'bg-orange-100 text-orange-700',
  cancelled: 'bg-red-100 text-red-700',
}

function StatusBadge({ order }: { order: OcOrder }) {
  if (order.__superseded) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-500">
        Superseded
      </span>
    )
  }
  return (
    <div>
      <span
        className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
          STATUS_STYLES[order.status] ?? 'bg-blue-100 text-blue-700'
        }`}
      >
        {statusLabel(order.status)}
      </span>
      {order.current_stage && (
        <p className="text-[11px] text-gray-400 mt-0.5">Stage: {stageLabel(order.current_stage)}</p>
      )}
    </div>
  )
}

function ItemCell({ order, tokens }: { order: OcOrder; tokens: string[] }) {
  const items = ((order.line_items ?? []) as Record<string, any>[]).filter((li) => lineText(li) || li.productCode)
  if (items.length === 0) return <span className="text-gray-400">—</span>
  const matched =
    tokens.length > 0
      ? items.find((li) => {
          const text = Object.values(li).map((v) => String(v ?? '').toLowerCase()).join(' ')
          return tokens.every((t) => text.includes(t))
        })
      : undefined
  const shown = matched ?? items[0]
  const more = items.length - 1
  const text = lineText(shown) || String(shown.productCode)
  return (
    <div className="max-w-[260px]">
      <p className="text-gray-700 truncate" title={text}>
        {text}
      </p>
      <p className="text-[11px] text-gray-400 truncate">
        {shown.productCode ? `Code: ${shown.productCode}` : ''}
        {shown.productCode && more > 0 ? ' · ' : ''}
        {more > 0 ? `+${more} more item${more > 1 ? 's' : ''}` : ''}
      </p>
    </div>
  )
}

export default function OcListPage() {
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [pdfTarget, setPdfTarget] = useState<OcOrder | null>(null)
  const [pdfError, setPdfError] = useState('')
  const [viewTarget, setViewTarget] = useState<OcOrder | null>(null)
  const [invoiceTarget, setInvoiceTarget] = useState<OcOrder | null>(null)

  const { data, error, isLoading, mutate } = useSWR('/api/orders/oc-list', fetcher, { keepPreviousData: true })

  const groups = useMemo<OcGroup[]>(() => {
    const orders = (data?.orders ?? []) as OcOrder[]
    const versions = (data?.versions ?? {}) as Record<string, Array<{ amendment_number: number; order: OcOrder }>>
    return orders.map((o) => {
      const current = Number(o.oc_amendment_number ?? 0)
      const earlier = (versions[o.id] ?? [])
        .filter((v) => Number(v.amendment_number) !== current)
        .sort((a, b) => b.amendment_number - a.amendment_number)
        .map((v) => ({
          ...o,
          ...(v.order ?? {}),
          id: o.id,
          order_number: o.order_number,
          oc_amendment_number: v.amendment_number,
          __superseded: true,
        }))
      return { key: o.id, latest: o, earlier }
    })
  }, [data])

  const tokens = useMemo(() => search.trim().toLowerCase().split(/\s+/).filter(Boolean), [search])
  const searching = tokens.length > 0

  const options = useMemo(() => {
    const latest = groups.map((g) => g.latest)
    const uniq = (xs: (string | null | undefined)[]) => Array.from(new Set(xs.filter(Boolean) as string[])).sort()
    return {
      statuses: uniq(latest.map((o) => o.status)),
      stages: uniq(latest.map((o) => o.current_stage)),
      customers: uniq(latest.map((o) => o.customer_name)),
    }
  }, [groups])

  const filtered = useMemo(() => {
    const min = filters.minAmount === '' ? null : Number(filters.minAmount)
    const max = filters.maxAmount === '' ? null : Number(filters.maxAmount)
    return groups.filter((g) => {
      const o = g.latest
      if (filters.status && o.status !== filters.status) return false
      if (filters.stage && o.current_stage !== filters.stage) return false
      if (filters.customer && o.customer_name !== filters.customer) return false
      const amended = Number(o.oc_amendment_number ?? 0) > 0
      if (filters.amendment === 'amended' && !amended) return false
      if (filters.amendment === 'original' && amended) return false
      const day = o.created_at ? String(o.created_at).slice(0, 10) : ''
      if (filters.from && (!day || day < filters.from)) return false
      if (filters.to && (!day || day > filters.to)) return false
      const amount = ocGrandTotal(o)
      if (min !== null && Number.isFinite(min) && amount < min) return false
      if (max !== null && Number.isFinite(max) && amount > max) return false
      if (searching && !(versionMatches(o, tokens) || g.earlier.some((e) => versionMatches(e, tokens)))) return false
      return true
    })
  }, [groups, filters, tokens, searching])

  const latestList = groups.map((g) => g.latest)
  const total = latestList.length
  const amendedCount = latestList.filter((o) => Number(o.oc_amendment_number ?? 0) > 0).length
  const completedCount = latestList.filter((o) => o.status === 'completed').length
  const totalValue = latestList.reduce((s, o) => s + ocGrandTotal(o), 0)
  const filtersActive = JSON.stringify(filters) !== JSON.stringify(EMPTY_FILTERS)

  const handlePdfDone = useCallback((err?: string) => {
    setPdfTarget(null)
    if (err) setPdfError(err)
  }, [])

  const startPdf = (o: OcOrder) => {
    if (pdfTarget) return
    setPdfError('')
    setPdfTarget(o)
  }

  const setFilter = <K extends keyof Filters>(key: K, value: Filters[K]) =>
    setFilters((prev) => ({ ...prev, [key]: value }))

  const btn = 'inline-flex items-center gap-1 px-2.5 py-1 rounded border text-xs transition-colors disabled:opacity-60'
  const field =
    'border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white text-gray-800'

  const renderActions = (o: OcOrder, isLatest: boolean) => {
    const busy = pdfTarget === o
    return (
      <div className="inline-flex items-center gap-1.5 flex-wrap justify-center">
        <button
          type="button"
          onClick={() => setViewTarget(o)}
          className={`${btn} border-gray-200 text-gray-600 hover:bg-gray-100`}
        >
          <Eye size={12} /> View
        </button>
        <button
          type="button"
          onClick={() => startPdf(o)}
          disabled={!!pdfTarget}
          className={`${btn} border-gray-200 text-gray-600 hover:bg-gray-100`}
        >
          {busy ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />} PDF
        </button>
        <button
          type="button"
          onClick={() => exportOcToExcel(o)}
          className={`${btn} border-gray-200 text-gray-600 hover:bg-gray-100`}
        >
          <FileSpreadsheet size={12} /> Excel
        </button>
        {isLatest && (
          <>
            <Link
              href={`/dashboard/orders/${o.id}/amend`}
              className={`${btn} border-amber-200 text-amber-700 hover:bg-amber-50`}
            >
              <FilePenLine size={12} /> Amend
            </Link>
            <button
              type="button"
              onClick={() => setInvoiceTarget(o)}
              className={`${btn} border-blue-200 text-blue-700 hover:bg-blue-50`}
            >
              <Receipt size={12} /> Invoice
            </button>
          </>
        )}
        <Link
          href={`/dashboard/orders/${o.id}/history`}
          className={`${btn} border-gray-200 text-gray-600 hover:bg-gray-100`}
        >
          <History size={12} /> History
        </Link>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-gray-800">OC List</h1>
          <p className="text-xs text-gray-500 mt-0.5">
            View, download, amend, and invoice Order Confirmations
          </p>
        </div>
      </div>

      <div className="px-6 py-5 space-y-5">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Total OCs', value: total, color: 'text-blue-600', bg: 'bg-blue-50', icon: FileText },
            { label: 'Amended OCs', value: amendedCount, color: 'text-amber-600', bg: 'bg-amber-50', icon: Layers },
            { label: 'Completed', value: completedCount, color: 'text-green-600', bg: 'bg-green-50', icon: PackageCheck },
          ].map((c) => (
            <div key={c.label} className="bg-white border border-gray-200 rounded-xl p-4 flex items-center gap-4">
              <div className={`w-10 h-10 rounded-full ${c.bg} ${c.color} flex items-center justify-center shrink-0`}>
                <c.icon size={20} />
              </div>
              <div>
                <p className={`text-2xl font-bold ${c.color}`}>{c.value}</p>
                <p className="text-xs text-gray-500">{c.label}</p>
              </div>
            </div>
          ))}
          <div className="bg-white border border-gray-200 rounded-xl p-4 flex items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
              <FileSpreadsheet size={20} />
            </div>
            <div>
              <p className="text-lg font-bold text-slate-700">{money(totalValue)}</p>
              <p className="text-xs text-gray-500">Total OC Value</p>
            </div>
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap gap-3 items-end">
            <div className="flex flex-col gap-1 flex-1 min-w-48">
              <label htmlFor="oc-search" className="text-xs font-medium text-gray-600">
                Search
              </label>
              <input
                id="oc-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="OC number, customized / standard item ID, customer, product details, description..."
                className={field}
              />
              <p className="text-[11px] text-gray-400">
                Searches every saved version, including earlier amendments. Separate words must all match.
              </p>
            </div>
            <button
              onClick={() => {
                setSearch('')
                setFilters(EMPTY_FILTERS)
              }}
              className="flex items-center gap-1.5 border border-gray-300 text-gray-600 text-sm px-4 py-2 rounded-lg hover:bg-gray-50 transition-colors"
            >
              <Search size={14} /> Clear
            </button>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="oc-status" className="text-xs font-medium text-gray-600">Order Status</label>
              <select id="oc-status" value={filters.status} onChange={(e) => setFilter('status', e.target.value)} className={field}>
                <option value="">All statuses</option>
                {options.statuses.map((s) => (
                  <option key={s} value={s}>{statusLabel(s)}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="oc-stage" className="text-xs font-medium text-gray-600">Current Stage</label>
              <select id="oc-stage" value={filters.stage} onChange={(e) => setFilter('stage', e.target.value)} className={field}>
                <option value="">All stages</option>
                {options.stages.map((s) => (
                  <option key={s} value={s}>{stageLabel(s)}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="oc-customer" className="text-xs font-medium text-gray-600">Customer</label>
              <select id="oc-customer" value={filters.customer} onChange={(e) => setFilter('customer', e.target.value)} className={field}>
                <option value="">All customers</option>
                {options.customers.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="oc-amend" className="text-xs font-medium text-gray-600">Amendments</label>
              <select
                id="oc-amend"
                value={filters.amendment}
                onChange={(e) => setFilter('amendment', e.target.value as Filters['amendment'])}
                className={field}
              >
                <option value="all">All OCs</option>
                <option value="amended">Amended only</option>
                <option value="original">Never amended</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="oc-from" className="text-xs font-medium text-gray-600">OC Date From</label>
              <input id="oc-from" type="date" value={filters.from} onChange={(e) => setFilter('from', e.target.value)} className={field} />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="oc-to" className="text-xs font-medium text-gray-600">OC Date To</label>
              <input id="oc-to" type="date" value={filters.to} onChange={(e) => setFilter('to', e.target.value)} className={field} />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="oc-min" className="text-xs font-medium text-gray-600">Min Amount</label>
              <input id="oc-min" type="number" min={0} value={filters.minAmount} onChange={(e) => setFilter('minAmount', e.target.value)} placeholder="0" className={field} />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="oc-max" className="text-xs font-medium text-gray-600">Max Amount</label>
              <input id="oc-max" type="number" min={0} value={filters.maxAmount} onChange={(e) => setFilter('maxAmount', e.target.value)} placeholder="No limit" className={field} />
            </div>
          </div>
          {filtersActive && (
            <button
              type="button"
              onClick={() => setFilters(EMPTY_FILTERS)}
              className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline"
            >
              <X size={12} /> Reset filters
            </button>
          )}
        </div>

        {pdfError && (
          <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-2">
            {pdfError}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-2">
            {error.message}
          </p>
        )}

        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100">
            <p className="text-sm font-semibold text-gray-700">
              Order Confirmations
              <span className="ml-2 text-xs font-normal text-gray-400">
                Showing {filtered.length} of {total}
              </span>
            </p>
            <button onClick={() => mutate()} className="text-gray-400 hover:text-gray-600" aria-label="Refresh">
              <RefreshCw size={14} />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100 text-xs text-gray-500 font-semibold uppercase tracking-wide">
                  <th className="text-left px-4 py-3 whitespace-nowrap">OC Number</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Amend.</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">OC Date</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Customer</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Product Detail</th>
                  <th className="text-right px-4 py-3 whitespace-nowrap">Items</th>
                  <th className="text-right px-4 py-3 whitespace-nowrap">Total Amount</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Order Status</th>
                  <th className="text-center px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {isLoading ? (
                  <tr>
                    <td colSpan={9} className="text-center py-16 text-gray-400">
                      <RefreshCw size={20} className="animate-spin mx-auto mb-2" />
                      Loading...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="text-center py-16">
                      <FileText size={32} className="mx-auto text-gray-300 mb-3" />
                      <p className="text-sm text-gray-400 font-medium">
                        {searching || filtersActive ? 'No OCs match your search or filters' : 'No OCs found'}
                      </p>
                    </td>
                  </tr>
                ) : (
                  filtered.map((g) => {
                    const o = g.latest
                    const matchingEarlier = searching ? g.earlier.filter((e) => versionMatches(e, tokens)) : []
                    const latestMatches = !searching || versionMatches(o, tokens)
                    const autoOpen = searching && !latestMatches && matchingEarlier.length > 0
                    const isOpen = expanded[g.key] ?? autoOpen
                    const chips = latestMatches ? matchedFieldLabels(o, search) : []
                    const rows: Array<{ order: OcOrder; latest: boolean }> = [{ order: o, latest: true }]
                    if (isOpen) g.earlier.forEach((e) => rows.push({ order: e, latest: false }))
                    return (
                      <Fragment key={g.key}>
                        {rows.map(({ order, latest }) => (
                          <tr
                            key={`${g.key}-${order.oc_amendment_number ?? 0}-${latest ? 'l' : 'e'}`}
                            className={latest ? 'hover:bg-gray-50 transition-colors' : 'bg-gray-50/70'}
                          >
                            <td className="px-4 py-3 whitespace-nowrap">
                              {latest ? (
                                <>
                                  <div className="flex items-center gap-1.5">
                                    {g.earlier.length > 0 ? (
                                      <button
                                        type="button"
                                        onClick={() => setExpanded((prev) => ({ ...prev, [g.key]: !isOpen }))}
                                        aria-expanded={isOpen}
                                        aria-label={`${isOpen ? 'Hide' : 'Show'} earlier amendments of ${o.order_number}`}
                                        className="text-gray-400 hover:text-gray-700"
                                      >
                                        {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                      </button>
                                    ) : (
                                      <span className="w-3.5" />
                                    )}
                                    <span className="font-medium text-blue-600">{o.order_number}</span>
                                    {g.earlier.length > 0 && (
                                      <span className="text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200 rounded px-1.5 py-0.5">
                                        {g.earlier.length + 1} versions
                                      </span>
                                    )}
                                  </div>
                                  {chips.length > 0 && searching && (
                                    <div className="ml-5 mt-1 flex gap-1 flex-wrap">
                                      {chips.map((c) => (
                                        <span key={c} className="text-[10px] bg-blue-50 text-blue-700 rounded px-1.5 py-0.5">
                                          {c}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                  {!latestMatches && matchingEarlier.length > 0 && (
                                    <p className="ml-5 mt-1 text-[10px] text-amber-700">
                                      Match found in earlier amendment{matchingEarlier.length > 1 ? 's' : ''}
                                    </p>
                                  )}
                                </>
                              ) : (
                                <span className="ml-5 text-gray-500">{order.order_number}</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap">
                              {order.oc_amendment_number ?? 0}
                              {latest && (
                                <span className="ml-1.5 text-[10px] font-medium text-green-700 bg-green-50 rounded px-1.5 py-0.5">
                                  Latest
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap">{formatDate(order.created_at)}</td>
                            <td className="px-4 py-3 text-gray-700 max-w-[200px] truncate">{order.customer_name || '—'}</td>
                            <td className="px-4 py-3">
                              <ItemCell order={order} tokens={latest && latestMatches ? tokens : []} />
                            </td>
                            <td className="px-4 py-3 text-right text-gray-700 font-medium">{order.line_items?.length ?? 0}</td>
                            <td className="px-4 py-3 text-right font-semibold text-gray-800 whitespace-nowrap">
                              {money(ocGrandTotal(order))}
                            </td>
                            <td className="px-4 py-3">
                              <StatusBadge order={order} />
                            </td>
                            <td className="px-4 py-3 text-center">{renderActions(order, latest)}</td>
                          </tr>
                        ))}
                      </Fragment>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {viewTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Order Confirmation ${viewTarget.order_number}`}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-8"
          onClick={(e) => {
            if (e.target === e.currentTarget) setViewTarget(null)
          }}
        >
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl mx-4 p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">
                Order Confirmation — {viewTarget.order_number}
                <span className="ml-2 text-xs font-medium text-gray-500">
                  Amendment {viewTarget.oc_amendment_number ?? 0}
                </span>
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => startPdf(viewTarget)}
                  disabled={!!pdfTarget}
                  className={`${btn} border-gray-200 text-gray-700 hover:bg-gray-100`}
                >
                  {pdfTarget === viewTarget ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />} PDF
                </button>
                <button
                  type="button"
                  onClick={() => exportOcToExcel(viewTarget)}
                  className={`${btn} border-gray-200 text-gray-700 hover:bg-gray-100`}
                >
                  <FileSpreadsheet size={12} /> Excel
                </button>
                <button
                  type="button"
                  onClick={() => setViewTarget(null)}
                  className="text-slate-400 hover:text-slate-600 p-1"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <OcDocumentSheet order={viewTarget} />
          </div>
        </div>
      )}

      {pdfTarget && <OcPdfCapture order={pdfTarget} onDone={handlePdfDone} />}

      {invoiceTarget && (
        <CreateInvoiceFlow
          order={{ id: invoiceTarget.id, order_number: invoiceTarget.order_number }}
          onClose={() => setInvoiceTarget(null)}
        />
      )}
    </div>
  )
}
