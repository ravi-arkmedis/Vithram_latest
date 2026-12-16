'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import {
  Plus, Search, RotateCcw, Loader2, Eye,
  ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight,
  ClipboardList, CheckCircle2, Clock, AlertTriangle, FileText,
} from 'lucide-react'
import { PlanWorkOrderReports } from '../PlanWorkOrderReports'

const TABS = ['Work Orders', 'PLAN-R-02 Work Order'] as const
type WorkOrdersTab = typeof TABS[number]

const fetcher = (url: string) => fetch(url).then(r => r.json())

const STATUS_COLORS: Record<string, string> = {
  Draft:           'bg-gray-100 text-gray-600',
  Planned:         'bg-blue-100 text-blue-700',
  'Ready For Release': 'bg-cyan-100 text-cyan-700',
  Released:        'bg-indigo-100 text-indigo-700',
  'Work in Progress': 'bg-orange-100 text-orange-700',
  'QC Inspection': 'bg-purple-100 text-purple-700',
  Completed:       'bg-green-100 text-green-700',
  Closed:          'bg-slate-100 text-slate-600',
  'On Hold':       'bg-yellow-100 text-yellow-700',
  Cancelled:       'bg-red-100 text-red-700',
  Rejected:        'bg-rose-100 text-rose-700',
}

const PRIORITY_COLORS: Record<string, string> = {
  Low:      'bg-green-100 text-green-700',
  Medium:   'bg-orange-100 text-orange-700',
  High:     'bg-red-100 text-red-700',
  Critical: 'bg-rose-100 text-rose-800 font-bold',
}

const PAGE_SIZE = 15

const STATUS_OPTIONS = ['Draft', 'Released', 'Work in Progress', 'Completed', 'On Hold', 'Cancelled'] as const

const fmtDate = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'

type ListRow = {
  key: string
  wo_id: string
  wo_number: string
  amendment_no: number | null
  is_current: boolean
  wo_date: string | null
  component_name: string | null
  component_code: string | null
  customer_order_no: string | null
  order_reference: string | null
  work_order_qty: number | null
  completed_qty: number | null
  balance_qty: number | null
  priority: string | null
  status: string | null
  short_closed?: boolean
  planned_start_date: string | null
  target_completion_date: string | null
}

// Windowed page numbers: never duplicated, never outside 1..totalPages.
function pageWindow(page: number, totalPages: number): number[] {
  const size = Math.min(5, totalPages)
  const start = Math.max(1, Math.min(page - 2, totalPages - size + 1))
  return Array.from({ length: size }, (_, i) => start + i)
}

export function WorkOrdersListScreen() {
  const [activeTab, setActiveTab] = useState<WorkOrdersTab>('Work Orders')

  const [search,       setSearch]   = useState('')
  const [applied,      setApplied]  = useState('')
  const [statusFilter, setStatus]   = useState('all')
  const [page,         setPage]     = useState(1)

  const params = new URLSearchParams()
  if (applied)                params.set('search', applied)
  if (statusFilter !== 'all') params.set('status', statusFilter)
  params.set('page',      String(page))
  params.set('page_size', String(PAGE_SIZE))

  const { data, isLoading, mutate } = useSWR(
    `/api/work-orders/list?${params.toString()}`,
    fetcher,
    { keepPreviousData: true },
  )

  const rows       = (data?.rows ?? []) as ListRow[]
  const total      = Number(data?.total ?? 0)
  const totalPages = Math.max(1, Number(data?.totalPages ?? 1))
  const currentPage = Math.min(page, totalPages)
  const counts     = data?.counts ?? { total: 0, draft: 0, workInProgress: 0, completed: 0 }

  function handleSearch() {
    setApplied(search.trim())
    setPage(1)
  }

  function handleReset() {
    setSearch('')
    setApplied('')
    setStatus('all')
    setPage(1)
    mutate()
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* ── Page Header ─────────────────────────────────────────────────────── */}
      <div className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-gray-800">Work Orders</h1>
            <p className="text-xs text-gray-500 mt-0.5">Manage and track manufacturing work orders</p>
          </div>
          {activeTab === 'Work Orders' && (
            <Link
              href="/dashboard/work-orders/create"
              className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
            >
              <Plus size={15} />
              Create Work Order
            </Link>
          )}
        </div>
      </div>

      {/* ── Tabs ────────────────────────────────────────────────────────────── */}
      <div className="bg-white border-b border-gray-200 px-6">
        <div className="flex gap-0">
          {TABS.map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`flex items-center gap-1.5 px-4 py-3 text-sm font-medium transition-colors border-b-2 -mb-px ${
                activeTab === tab
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              {tab === 'PLAN-R-02 Work Order' && <FileText size={14} />}
              {tab}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'PLAN-R-02 Work Order' ? (
        <div className="px-6 py-5">
          <PlanWorkOrderReports />
        </div>
      ) : (
      <div className="px-6 py-5 space-y-5">
        {/* ── Stat Cards (overall totals; each Work Order counted once by current status) ── */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Total',            value: counts.total,          icon: <ClipboardList size={20} />, color: 'text-blue-600',  bg: 'bg-blue-50'  },
            { label: 'Draft',            value: counts.draft,          icon: <Clock size={20} />,         color: 'text-orange-500',bg: 'bg-orange-50'},
            { label: 'Work in Progress', value: counts.workInProgress, icon: <AlertTriangle size={20} />, color: 'text-purple-600',bg: 'bg-purple-50'},
            { label: 'Completed',        value: counts.completed,      icon: <CheckCircle2 size={20} />,  color: 'text-green-600', bg: 'bg-green-50' },
          ].map(c => (
            <div key={c.label} className="bg-white border border-gray-200 rounded-xl p-4 flex items-center gap-4">
              <div className={`w-10 h-10 rounded-full ${c.bg} ${c.color} flex items-center justify-center shrink-0`}>
                {c.icon}
              </div>
              <div>
                <p className={`text-2xl font-bold ${c.color}`}>{c.value}</p>
                <p className="text-xs text-gray-500">{c.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* ── Filters ─────────────────────────────────────────────────────────── */}
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <div className="flex flex-wrap gap-3 items-end">
            {/* Status filter */}
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-gray-600">Status</label>
              <select
                value={statusFilter}
                onChange={e => { setStatus(e.target.value); setPage(1) }}
                className="border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
              >
                <option value="all">All Status</option>
                {STATUS_OPTIONS.map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>

            {/* Search */}
            <div className="flex flex-col gap-1 flex-1 min-w-48">
              <label className="text-xs font-medium text-gray-600">Search</label>
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229 && handleSearch()}
                placeholder="WO Number / Component / Customer / Customer Order No."
                className="border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex gap-2">
              <button
                onClick={handleSearch}
                className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
              >
                <Search size={14} />
                Search
              </button>
              <button
                onClick={handleReset}
                className="flex items-center gap-1.5 border border-gray-300 text-gray-600 hover:bg-gray-50 text-sm px-4 py-2 rounded-lg transition-colors"
              >
                <RotateCcw size={14} />
                Reset
              </button>
            </div>
          </div>
        </div>

        {/* ── Table ───────────────────────────────────────────────────────────── */}
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100">
            <p className="text-sm font-semibold text-gray-700">
              Work Orders
              <span className="ml-2 text-xs font-normal text-gray-400">
                Showing {rows.length > 0 ? (currentPage - 1) * PAGE_SIZE + 1 : 0}–{(currentPage - 1) * PAGE_SIZE + rows.length} of {total}
              </span>
            </p>
            <button
              onClick={handleReset}
              title="Reset"
              aria-label="Reset"
              className="text-gray-400 hover:text-gray-600 transition-colors"
            >
              <RotateCcw size={14} />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100 text-xs text-gray-500 font-semibold uppercase tracking-wide">
                  <th className="text-left px-4 py-3 whitespace-nowrap">WO Number</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Amendment No.</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">WO Date</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Component</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Order Reference</th>
                  <th className="text-right px-4 py-3 whitespace-nowrap">WO Qty</th>
                  <th className="text-right px-4 py-3 whitespace-nowrap">Completed</th>
                  <th className="text-right px-4 py-3 whitespace-nowrap">Balance</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Priority</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Status</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Planned Start Date</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Target Completion Date</th>
                  <th className="text-center px-4 py-3 whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {isLoading && !data ? (
                  <tr>
                    <td colSpan={13} className="text-center py-16 text-gray-400">
                      <Loader2 size={20} className="animate-spin mx-auto mb-2" />
                      Loading work orders...
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="text-center py-16">
                      <ClipboardList size={32} className="mx-auto text-gray-300 mb-3" />
                      <p className="text-sm text-gray-400 font-medium">No work orders found</p>
                      <p className="text-xs text-gray-400 mt-1">Try adjusting filters or create a new work order</p>
                      <Link
                        href="/dashboard/work-orders/create"
                        className="inline-flex items-center gap-1.5 mt-4 bg-blue-600 text-white text-xs font-medium px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
                      >
                        <Plus size={13} />
                        Create Work Order
                      </Link>
                    </td>
                  </tr>
                ) : rows.map(row => (
                  <tr key={row.key} className={`hover:bg-gray-50 transition-colors ${row.is_current ? '' : 'bg-gray-50/60'}`}>
                    <td className="px-4 py-3 font-medium text-blue-600 whitespace-nowrap">{row.wo_number || '—'}</td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{row.amendment_no ?? '—'}</td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{fmtDate(row.wo_date)}</td>
                    <td className="px-4 py-3 max-w-[160px]">
                      <p className="font-medium text-gray-800 truncate">{row.component_name || '—'}</p>
                      <p className="text-xs text-gray-400 truncate">{row.component_code || '—'}</p>
                    </td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{row.order_reference || '—'}</td>
                    <td className="px-4 py-3 text-right text-gray-700 font-medium">{row.work_order_qty ?? '—'}</td>
                    <td className="px-4 py-3 text-right text-green-600 font-medium">{row.completed_qty ?? '—'}</td>
                    <td className="px-4 py-3 text-right text-orange-500 font-medium">{row.balance_qty ?? '—'}</td>
                    <td className="px-4 py-3">
                      {row.priority ? (
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${PRIORITY_COLORS[row.priority] ?? 'bg-gray-100 text-gray-600'}`}>
                          {row.priority}
                        </span>
                      ) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      {row.status ? (
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${STATUS_COLORS[row.status] ?? 'bg-gray-100 text-gray-600'}`}>
                          {row.status}{row.short_closed ? ' - Short Closed' : ''}
                        </span>
                      ) : '—'}
                    </td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap text-xs">{fmtDate(row.planned_start_date)}</td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap text-xs">{fmtDate(row.target_completion_date)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 justify-center">
                        <Link
                          href={row.is_current
                            ? `/dashboard/work-orders/${row.wo_id}`
                            : `/dashboard/work-orders/${row.wo_id}?version=${row.amendment_no}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-gray-200 text-xs text-gray-600 hover:bg-gray-100 transition-colors"
                        >
                          <Eye size={12} />
                          View
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between px-5 py-3 border-t border-gray-100 bg-gray-50">
              <p className="text-xs text-gray-500">
                Page {currentPage} of {totalPages} &nbsp;·&nbsp; {total} matching records
              </p>
              <div className="flex items-center gap-1">
                <button onClick={() => setPage(1)}                  disabled={currentPage === 1}          aria-label="First page"    className="p-1.5 rounded hover:bg-gray-200 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"><ChevronsLeft  size={14} /></button>
                <button onClick={() => setPage(currentPage - 1)}    disabled={currentPage === 1}          aria-label="Previous page" className="p-1.5 rounded hover:bg-gray-200 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"><ChevronLeft   size={14} /></button>
                {pageWindow(currentPage, totalPages).map(pg => (
                  <button
                    key={pg}
                    onClick={() => setPage(pg)}
                    aria-current={pg === currentPage ? 'page' : undefined}
                    className={`w-7 h-7 rounded text-xs font-medium transition-colors ${pg === currentPage ? 'bg-blue-600 text-white' : 'hover:bg-gray-200 text-gray-600'}`}
                  >
                    {pg}
                  </button>
                ))}
                <button onClick={() => setPage(currentPage + 1)}    disabled={currentPage === totalPages} aria-label="Next page"     className="p-1.5 rounded hover:bg-gray-200 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"><ChevronRight  size={14} /></button>
                <button onClick={() => setPage(totalPages)}         disabled={currentPage === totalPages} aria-label="Last page"     className="p-1.5 rounded hover:bg-gray-200 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"><ChevronsRight size={14} /></button>
              </div>
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  )
}
