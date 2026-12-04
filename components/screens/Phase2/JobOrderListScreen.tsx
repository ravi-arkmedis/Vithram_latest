'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import {
  Plus, Search, RefreshCw, Download, Filter,
  ClipboardList, FileText, CheckCircle, AlertCircle, AlertTriangle, Paperclip, Eye, X,
} from 'lucide-react'

// A failed load throws so a Refresh that fails keeps the last good list instead of replacing it with an empty one.
const fetcher = async (url: string) => {
  const res = await fetch(url, { cache: 'no-store' })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body?.error ?? 'Failed to load job orders.')
  return body
}

const compareJoNumber = (a: any, b: any) =>
  String(a.jo_number ?? '').localeCompare(String(b.jo_number ?? ''), undefined, { numeric: true })

function fmtQty(v: unknown) {
  const n = Number(v)
  return Number.isFinite(n) ? String(Number(n.toFixed(3))) : '0'
}

function isoDate(d: string | null | undefined) {
  return d ? String(d).slice(0, 10) : ''
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    Draft:        'bg-gray-100 text-gray-600 border-gray-200',
    'In Progress':'bg-yellow-50 text-yellow-700 border-yellow-200',
    Completed:    'bg-green-50 text-green-700 border-green-200',
    Cancelled:    'bg-red-50 text-red-500 border-red-200',
  }
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold border ${map[status] ?? 'bg-gray-100 text-gray-600 border-gray-200'}`}>
      {status}
    </span>
  )
}

function PriorityBadge({ priority }: { priority: string }) {
  const map: Record<string, string> = {
    Low:      'bg-green-50 text-green-700 border-green-200',
    Medium:   'bg-orange-50 text-orange-600 border-orange-200',
    High:     'bg-red-50 text-red-600 border-red-200',
    Critical: 'bg-red-100 text-red-800 border-red-300',
  }
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold border ${map[priority] ?? 'bg-gray-100 text-gray-600 border-gray-200'}`}>
      {priority}
    </span>
  )
}

// Read-only popup of one JO's saved notes. It only reads; adding / deleting notes stays in the saved JO.
function NotesPopup({ jo, onClose }: { jo: any; onClose: () => void }) {
  const { data, error, isLoading } = useSWR(`/api/job-orders/${jo.id}/notes`, fetcher, { revalidateOnFocus: false })
  const notes: any[] = data?.notes ?? []

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Notes for ${jo.jo_number ?? 'Job Order'}`}
        className="bg-white rounded-lg shadow-xl w-full max-w-lg flex flex-col max-h-[80vh]"
        onClick={e => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-gray-900">Notes</div>
            <div className="text-[11px] text-gray-500 truncate">{jo.jo_number ?? '—'}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notes"
            className="p-1 rounded text-gray-500 hover:bg-gray-100"
          >
            <X size={16} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-2">
          {isLoading ? (
            <div className="py-8 flex justify-center"><RefreshCw size={16} className="animate-spin text-gray-400" /></div>
          ) : error ? (
            <div role="alert" className="py-6 text-center text-xs text-red-500">{error.message || 'Notes could not be loaded.'}</div>
          ) : notes.length === 0 ? (
            <div className="py-6 text-center text-xs text-gray-400">No notes saved for this Job Order.</div>
          ) : (
            <ul className="divide-y divide-gray-100">
              {notes.map(n => (
                <li key={n.id} className="py-2.5">
                  <div className="text-xs text-gray-800 whitespace-pre-wrap break-words">{n.note}</div>
                  <div className="mt-1 text-[10px] text-gray-500">
                    {n.user_name ?? 'Unknown'} · {n.created_at
                      ? new Date(n.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })
                      : '—'}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

export function JobOrderListScreen() {
  const { data, error, isLoading, isValidating, mutate } = useSWR('/api/job-orders', fetcher)
  const jobOrders: any[] = data?.jobOrders ?? []
  const [notesJo, setNotesJo] = useState<any | null>(null)

  const statusWarning: string | null = data?.statusWarning ?? null
  const [exporting,  setExporting]  = useState(false)
  const [exportNote, setExportNote] = useState<string | null>(null)

  const [search,        setSearch]        = useState('')
  const [filterStatus,  setFilterStatus]  = useState('')
  const [overdueOnly,   setOverdueOnly]   = useState(false)
  const [filterPriority,setFilterPriority]= useState('')
  const [page,          setPage]          = useState(1)
  const PAGE_SIZE = 15

  // Search matches JO No., the JO's saved linked WO No., component code/name and vendor
  // (plus the Customer Order No. / Customer Name columns that were already searchable).
  const q = search.trim().toLowerCase()
  const matched = jobOrders.filter(jo => {
    const matchSearch = !q || [
      jo.jo_number, jo.wo_number, jo.component_code, jo.component_name, jo.vendor_name,
      jo.order_number, jo.customer_name_from_order,
      ...(Array.isArray(jo.rework_refs) ? jo.rework_refs : []),
    ].some(f => String(f ?? '').toLowerCase().includes(q))
    const matchStatus   = !filterStatus   || jo.list_status === filterStatus
    const matchOverdue  = !overdueOnly    || jo.is_overdue === true
    const matchPriority = !filterPriority || jo.priority === filterPriority
    return matchSearch && matchStatus && matchOverdue && matchPriority
  })

  // Results that all belong to one searched WO are arranged by the saved Operation Sequence (JOs without a valid
  // saved operation last). JOs of the same operation keep their own rows, ordered by JO Number. Display only.
  const woIds = new Set(matched.map(jo => jo.work_order_id ?? null))
  const singleWo = Boolean(q) && matched.length > 1 && woIds.size === 1 && !woIds.has(null)
  const filtered = singleWo
    ? [...matched].sort((a, b) => {
        const sa = a.op_seq_no ?? Number.POSITIVE_INFINITY
        const sb = b.op_seq_no ?? Number.POSITIVE_INFINITY
        return sa !== sb ? (sa < sb ? -1 : 1) : compareJoNumber(a, b)
      })
    : matched

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  // After a Refresh the list can shrink; never stay on a page that no longer exists.
  const currentPage = Math.min(page, totalPages)
  const paginated  = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)

  // Card totals cover every accessible JO and ignore the search / filters.
  const total       = jobOrders.length
  const draft       = jobOrders.filter(j => j.list_status === 'Draft').length
  const inProgress  = jobOrders.filter(j => j.list_status === 'In Progress').length
  const completed   = jobOrders.filter(j => j.list_status === 'Completed').length
  const overdue     = jobOrders.filter(j => j.is_overdue === true).length

  type CardKey = 'total' | 'Draft' | 'In Progress' | 'Completed' | 'overdue'
  const activeCard: CardKey = overdueOnly ? 'overdue' : ((filterStatus || 'total') as CardKey)

  // Card clicks only change the display; search text and priority are kept.
  function selectCard(key: CardKey) {
    if (key === 'total') { setFilterStatus(''); setOverdueOnly(false) }
    else if (key === 'overdue') {
      setOverdueOnly(true)
      if (filterStatus !== 'In Progress') setFilterStatus('')
    } else { setFilterStatus(key); setOverdueOnly(false) }
    setPage(1)
  }

  // Overdue is a warning within In Progress, so only All Status / In Progress can stay combined with it.
  function changeStatus(value: string) {
    setFilterStatus(value)
    if (value && value !== 'In Progress') setOverdueOnly(false)
    setPage(1)
  }

  const stats: { key: CardKey; label: string; value: number; icon: React.ReactNode; bg: string }[] = [
    { key: 'total',       label: 'Total JOs',   value: total,      icon: <ClipboardList size={18} className="text-blue-600" />,   bg: 'bg-blue-50 border-blue-200' },
    { key: 'Draft',       label: 'Draft',       value: draft,      icon: <FileText size={18} className="text-gray-600" />,        bg: 'bg-gray-50 border-gray-200' },
    { key: 'In Progress', label: 'In Progress', value: inProgress, icon: <AlertCircle size={18} className="text-yellow-600" />,   bg: 'bg-yellow-50 border-yellow-200' },
    { key: 'Completed',   label: 'Completed',   value: completed,  icon: <CheckCircle size={18} className="text-green-600" />,    bg: 'bg-green-50 border-green-200' },
    { key: 'overdue',     label: 'Overdue',     value: overdue,    icon: <AlertTriangle size={18} className="text-red-600" />,    bg: 'bg-red-50 border-red-200' },
  ]

  function fmtDate(d: string | null) {
    if (!d) return '—'
    return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
  }

  // Exports every JO matching the current search / status / priority / card across all pages, in the same order
  // and with the same saved values as the list. Read-only: the workbook is built in the browser from loaded data.
  async function exportToExcel() {
    setExportNote(null)
    if (filtered.length === 0) {
      setExportNote('No Job Orders match the current search and filters, so there is nothing to export.')
      return
    }
    setExporting(true)
    try {
      const XLSX = await import('xlsx')
      const rows = filtered.map(jo => ({
        'JO Number':                jo.jo_number ?? '',
        'JO Date':                  isoDate(jo.jo_date),
        'Component Code':           jo.component_code ?? '',
        'Component Name':           jo.component_name ?? '',
        'Customer Order No':        jo.order_number ?? '',
        'Customer Name':            jo.customer_name_from_order ?? '',
        'Vendor':                   jo.vendor_name ?? '',
        'Linked WO':                jo.wo_number ?? '',
        'Operation Sequence':       jo.op_seq_no ?? '',
        'Operation Code':           jo.op_code ?? '',
        'Operation Name':           jo.op_name ?? '',
        'JO Qty':                   Number(jo.job_order_qty) || 0,
        'JO Qty UOM':               jo.uom ?? '',
        'Pending Return Qty':       jo.pending_return_qty == null ? '' : Number(jo.pending_return_qty),
        'Pending Return Qty UOM':   jo.uom ?? '',
        'Expected Return':          isoDate(jo.expected_return_date),
        'Sent Date':                isoDate(jo.sent_date),
        'Priority':                 jo.priority ?? 'Medium',
        'Status':                   jo.list_status ?? 'Draft',
        'Overdue':                  jo.is_overdue ? 'Yes' : 'No',
        'Attachments':              Array.isArray(jo.attachments) ? jo.attachments.length : 0,
        'Notes':                    jo.notes_count == null ? '' : Number(jo.notes_count),
      }))
      const ws = XLSX.utils.json_to_sheet(rows)
      ws['!cols'] = Object.keys(rows[0]).map(k => ({ wch: Math.max(12, k.length + 2) }))
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, 'Job Orders')
      const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
      const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `job-orders-${new Date().toISOString().slice(0, 10)}.xlsx`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch (e: any) {
      setExportNote(`Export failed: ${e?.message ?? 'unknown error'}. No Job Order was changed.`)
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="flex flex-col min-h-screen bg-gray-50">

      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-6 py-4 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold text-gray-900">Job Orders</h1>
          <p className="text-xs text-gray-500 mt-0.5">Outsource operations to vendors and track component return.</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => { setExportNote(null); mutate() }}
            disabled={isValidating}
            className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50 disabled:opacity-60"
          >
            <RefreshCw size={13} className={isValidating ? 'animate-spin' : ''} /> Refresh
          </button>
          <button
            type="button"
            onClick={exportToExcel}
            disabled={exporting || isLoading || !data}
            className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50 disabled:opacity-60"
          >
            <Download size={13} /> {exporting ? 'Exporting...' : 'Export'}
          </button>
          <Link
            href="/dashboard/job-order/create"
            className="flex items-center gap-1.5 px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold"
          >
            <Plus size={13} /> Create Job Order
          </Link>
        </div>
      </div>

      <div className="flex-1 p-6 space-y-4">

        {/* Stat cards */}
        <div className="grid grid-cols-5 gap-3">
          {stats.map(s => (
            <button
              key={s.label}
              type="button"
              aria-pressed={activeCard === s.key}
              onClick={() => selectCard(s.key)}
              className={`bg-white border rounded-lg p-3 flex items-center gap-3 text-left transition-shadow hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-400 ${s.bg.split(' ')[1]} ${activeCard === s.key ? 'ring-2 ring-blue-500' : ''}`}
            >
              <div className={`p-2 rounded-lg ${s.bg}`}>{s.icon}</div>
              <div>
                <div className="text-xs text-gray-500">{s.label}</div>
                <div className="text-xl font-bold text-gray-900">{s.value}</div>
              </div>
            </button>
          ))}
        </div>

        {statusWarning && (
          <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-lg px-3 py-2">
            {statusWarning}
          </div>
        )}
        {exportNote && (
          <div role="alert" className="bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-lg px-3 py-2">
            {exportNote}
          </div>
        )}
        {error && data && (
          <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3 py-2">
            Refresh failed. Showing the last loaded list; nothing was changed.
          </div>
        )}

        {/* Filters bar */}
        <div className="bg-white border border-gray-200 rounded-lg p-3 flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2 flex-1 min-w-[180px]">
            <Search size={14} className="text-gray-400 shrink-0" />
            <input
              value={search}
              onChange={e => { setSearch(e.target.value); setPage(1) }}
              placeholder="Search JO No., RW ref, WO No., component, vendor..."
              className="w-full text-xs bg-transparent focus:outline-none text-gray-700"
            />
          </div>
          <div className="flex items-center gap-2">
            <Filter size={13} className="text-gray-400" />
            <select
              value={filterStatus}
              onChange={e => changeStatus(e.target.value)}
              className="border border-gray-200 rounded px-2 py-1.5 text-xs text-gray-700 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400"
            >
              <option value="">All Status</option>
              {['Draft','In Progress','Completed','Cancelled'].map(s => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <select
              value={filterPriority}
              onChange={e => { setFilterPriority(e.target.value); setPage(1) }}
              className="border border-gray-200 rounded px-2 py-1.5 text-xs text-gray-700 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400"
            >
              <option value="">All Priority</option>
              {['Low','Medium','High','Critical'].map(p => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </div>
          <span className="text-xs text-gray-400 shrink-0">
            {filtered.length} result{filtered.length !== 1 ? 's' : ''}
          </span>
        </div>

        {/* Table */}
        <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
          {/* Table header label */}
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
            <span className="text-xs font-semibold text-blue-600">Job Orders ({filtered.length})</span>
          </div>

          {isLoading ? (
            <div className="py-16 flex justify-center">
              <RefreshCw size={20} className="animate-spin text-gray-400" />
            </div>
          ) : error && !data ? (
            <div className="py-16 text-center text-xs text-red-500">Failed to load job orders.</div>
          ) : paginated.length === 0 ? (
            <div className="py-16 text-center text-xs text-gray-400">
              {search || filterStatus || overdueOnly || filterPriority ? 'No results match your filters.' : 'No job orders yet. Create one to get started.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    <th className="px-4 py-2.5 text-left font-semibold text-gray-600 w-10">S.No.</th>
                    <th className="px-4 py-2.5 text-left font-semibold text-gray-600">JO Number</th>
                    <th className="px-4 py-2.5 text-left font-semibold text-gray-600">JO Date</th>
                    <th className="px-4 py-2.5 text-left font-semibold text-gray-600">Component</th>
                    <th className="px-4 py-2.5 text-left font-semibold text-gray-600">Customer Order No</th>
                    <th className="px-4 py-2.5 text-left font-semibold text-gray-600">Customer Name</th>
                    <th className="px-4 py-2.5 text-left font-semibold text-gray-600">Vendor</th>
                    <th className="px-4 py-2.5 text-left font-semibold text-gray-600">Linked WO</th>
                    <th className="px-4 py-2.5 text-left font-semibold text-gray-600">Operation Sequence</th>
                    <th className="px-4 py-2.5 text-left font-semibold text-gray-600">Operation Name</th>
                    <th className="px-4 py-2.5 text-right font-semibold text-gray-600">JO Qty</th>
                    <th className="px-4 py-2.5 text-right font-semibold text-gray-600">Pending Return Qty</th>
                    <th className="px-4 py-2.5 text-left font-semibold text-gray-600">Expected Return</th>
                    <th className="px-4 py-2.5 text-left font-semibold text-gray-600">Sent Date</th>
                    <th className="px-4 py-2.5 text-center font-semibold text-gray-600">Priority</th>
                    <th className="px-4 py-2.5 text-center font-semibold text-gray-600">Status</th>
                    <th className="px-4 py-2.5 text-center font-semibold text-gray-600">Attachments</th>
                    <th className="px-4 py-2.5 text-center font-semibold text-gray-600">Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((jo, idx) => (
                    <tr key={jo.id} className="border-b border-gray-100 hover:bg-blue-50/30 transition-colors">
                      <td className="px-4 py-2.5 text-gray-500">{(currentPage - 1) * PAGE_SIZE + idx + 1}</td>
                      <td className="px-4 py-2.5">
                        <Link
                          href={`/dashboard/job-order/${jo.id}`}
                          className="text-blue-600 font-medium hover:underline"
                        >
                          {jo.jo_number ?? '—'}
                        </Link>
                        {(Number(jo.rework_count) > 0 || Number(jo.rework_pending_qty) > 0) && (
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            {Number(jo.rework_count) > 0 && (
                              <Link
                                href={`/dashboard/job-order/${jo.id}?section=rework`}
                                title="Open Rework History"
                                className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-medium hover:underline"
                              >
                                Rework ({jo.rework_count})
                              </Link>
                            )}
                            {Number(jo.rework_pending_qty) > 0 && (
                              <span
                                title={`${fmtQty(jo.rework_pending_qty)} ${jo.uom ?? ''} of QC-classified rework not yet sent`}
                                className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-medium"
                              >
                                Rework Pending
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-gray-700">{fmtDate(jo.jo_date)}</td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-gray-800">{jo.component_code ?? '—'}</div>
                        <div className="text-[10px] text-gray-400">{jo.component_name ?? ''}</div>
                      </td>
                      <td className="px-4 py-2.5 text-gray-700">{jo.order_number ?? '—'}</td>
                      <td className="px-4 py-2.5 text-gray-700">{jo.customer_name_from_order ?? '—'}</td>
                      <td className="px-4 py-2.5 text-gray-700">{jo.vendor_name ?? '—'}</td>
                      <td className="px-4 py-2.5">
                        {jo.wo_link_id && jo.wo_number ? (
                          <Link
                            href={`/dashboard/work-orders/${jo.wo_link_id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 font-medium hover:underline"
                          >
                            {jo.wo_number}
                          </Link>
                        ) : jo.wo_number ? (
                          <span className="text-gray-700" title="No valid saved Work Order link">{jo.wo_number}</span>
                        ) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-gray-700">{jo.op_seq_no ?? '—'}</td>
                      <td className="px-4 py-2.5">
                        {jo.op_name || jo.op_code ? (
                          <>
                            <div className="font-medium text-gray-800">{jo.op_name ?? '—'}</div>
                            <div className="text-[10px] text-gray-400">{jo.op_code ?? ''}</div>
                          </>
                        ) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-medium text-gray-800">
                        {jo.job_order_qty ?? 0}
                        <span className="text-gray-400 font-normal ml-0.5">{jo.uom ?? ''}</span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-medium text-gray-800">
                        {jo.pending_return_qty == null ? '—' : (
                          <>
                            {fmtQty(jo.pending_return_qty)}
                            <span className="text-gray-400 font-normal ml-0.5">{jo.uom ?? ''}</span>
                          </>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-gray-700">{fmtDate(jo.expected_return_date)}</td>
                      <td className="px-4 py-2.5 text-gray-700">{fmtDate(jo.sent_date)}</td>
                      <td className="px-4 py-2.5 text-center">
                        <PriorityBadge priority={jo.priority ?? 'Medium'} />
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <div className="flex flex-col items-center gap-1">
                          <StatusBadge status={jo.list_status ?? 'Draft'} />
                          {jo.is_overdue && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold border bg-red-50 text-red-600 border-red-200">
                              Overdue
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        {Array.isArray(jo.attachments) && jo.attachments.length > 0 ? (
                          <div className="flex items-center justify-center gap-2">
                            <span className="inline-flex items-center gap-1 text-gray-500">
                              <Paperclip size={12} />
                              {jo.attachments.length}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {jo.attachments.slice(0, 3).map((a: any) => (
                                <a
                                  key={a.id}
                                  href={a.signedUrl ?? '#'}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={a.file_name ?? 'Attachment'}
                                  className="text-blue-600 hover:text-blue-700"
                                >
                                  <Eye size={13} />
                                </a>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        {jo.notes_count == null ? (
                          <span className="text-gray-400">—</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setNotesJo(jo)}
                            className="text-blue-600 font-medium hover:underline whitespace-nowrap"
                          >
                            Notes ({jo.notes_count})
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="px-4 py-3 border-t border-gray-100 flex items-center justify-between">
              <span className="text-xs text-gray-500">
                Showing {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filtered.length)} of {filtered.length}
              </span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setPage(Math.max(1, currentPage - 1))}
                  disabled={currentPage === 1}
                  className="px-2 py-1 border border-gray-200 rounded text-xs text-gray-600 hover:bg-gray-50 disabled:opacity-40"
                >
                  Prev
                </button>
                {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => i + 1).map(n => (
                  <button
                    key={n}
                    onClick={() => setPage(n)}
                    className={`px-2 py-1 rounded text-xs border ${n === currentPage ? 'bg-blue-600 text-white border-blue-600' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}
                  >
                    {n}
                  </button>
                ))}
                <button
                  onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
                  disabled={currentPage === totalPages}
                  className="px-2 py-1 border border-gray-200 rounded text-xs text-gray-600 hover:bg-gray-50 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      {notesJo && <NotesPopup jo={notesJo} onClose={() => setNotesJo(null)} />}
    </div>
  )
}
