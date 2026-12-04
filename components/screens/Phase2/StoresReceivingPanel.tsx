'use client'

import React, { Fragment, useMemo, useRef, useState } from 'react'
import useSWR from 'swr'
import { AlertTriangle, ChevronDown, ChevronRight, Info, PackageCheck, RefreshCw, Search } from 'lucide-react'
import SupplierReturnDialog from './SupplierReturnDialog'
import SupplierReturnCorrectionDialog from './SupplierReturnCorrectionDialog'
import { SupplierReturnHistoryLoader } from './SupplierReturnHistory'
import StoresProductionReturns from './StoresProductionReturns'

interface ReceivingRow {
  heat_source_id: string
  grn_line_item_id: string
  testing_entry_id: string
  grn_number: string | null
  receipt_date: string | null
  supplier_name: string | null
  item_code: string | null
  item_name: string | null
  heat_no: string
  material_qty: number
  uom: string | null
  quality_decision: 'Approved' | 'Rejected'
  rejection_reason: string | null
  decided_by_name: string | null
  decided_at: string | null
  state: 'awaiting_action' | 'received' | 'returned'
  action: 'receive_into_stock' | 'record_supplier_return' | null
  stock_received_qty: number
  received_at: string | null
  received_by_name: string | null
  stock_receipt_date?: string | null
  min_receipt_date?: string | null
  max_receipt_date?: string | null
  min_return_date?: string | null
  max_return_date?: string | null
  supplier_return?: {
    returned_qty: number
    uom: string | null
    return_date: string | null
    document_reference: string | null
    has_file: boolean
    file_name: string | null
    recorded_at: string | null
    recorded_by_name: string | null
    correction_version?: number
    last_corrected_at?: string | null
    last_corrected_by_name?: string | null
  } | null
  testing: {
    testing_lab: string | null
    sample_sent_date: string | null
    tests_requested: string | null
    reports: { report_number: string | null; report_date: string | null; tests_covered: string | null }[]
  }
}

interface ReceivingResponse {
  rows?: ReceivingRow[]
  error?: string
  setup_required?: boolean
  setup_hint?: string
}

class LoadError extends Error {
  setup: boolean
  constructor(message: string, setup: boolean) {
    super(message)
    this.setup = setup
  }
}

const fetcher = async (url: string): Promise<ReceivingRow[]> => {
  let res: Response
  try {
    res = await fetch(url, { cache: 'no-store' })
  } catch {
    throw new LoadError('The receiving list could not be reached. Check your connection and try again.', false)
  }
  const body: ReceivingResponse = await res.json().catch(() => ({}))
  if (!res.ok || !Array.isArray(body.rows)) {
    throw new LoadError(body.error || `The receiving list could not be loaded (status ${res.status}).`, !!body.setup_required)
  }
  return body.rows
}

const formatDate = (value: string | null) => {
  if (!value) return '—'
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

const formatDateTime = (value: string | null) => {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

const formatQty = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 3 })

const ACTION_LABEL = {
  receive_into_stock: 'Receive into Stock',
  record_supplier_return: 'Record Supplier Return',
} as const

type View = 'action' | 'completed'

// Raw Material Receiving: one row per externally tested heat with an effective Quality decision.
// This tab only reads. Receiving and supplier-return posting are built separately, so the action is shown for the
// matching condition but cannot be submitted from here yet.
export default function StoresReceivingPanel() {
  const { data, error, isLoading, isValidating, mutate } = useSWR<ReceivingRow[], LoadError>('/api/stores/receiving', fetcher, {
    revalidateOnFocus: false,
  })
  const [view, setView] = useState<View>('action')
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)
  const [dates, setDates] = useState<Record<string, string>>({})
  const [busyId, setBusyId] = useState<string | null>(null)
  const [notes, setNotes] = useState<Record<string, { ok: boolean; text: string }>>({})
  const inFlight = useRef<Set<string>>(new Set())
  const [returnTargetId, setReturnTargetId] = useState<string | null>(null)
  const [correctTargetId, setCorrectTargetId] = useState<string | null>(null)

  const dateFor = (r: ReceivingRow) => dates[r.heat_source_id] ?? r.max_receipt_date ?? ''

  const dateProblem = (r: ReceivingRow): string | null => {
    const value = dateFor(r)
    if (!value) return 'Enter the Stock Receipt Date.'
    if (r.max_receipt_date && value > r.max_receipt_date) return 'Stock Receipt Date cannot be in the future.'
    if (r.min_receipt_date && value < r.min_receipt_date) {
      return `Stock Receipt Date cannot be earlier than the Quality approval date (${formatDate(r.min_receipt_date)}).`
    }
    return null
  }

  const receiveIntoStock = async (r: ReceivingRow) => {
    const id = r.heat_source_id
    if (inFlight.current.has(id)) return
    const problem = dateProblem(r)
    if (problem) {
      setNotes(n => ({ ...n, [id]: { ok: false, text: problem } }))
      return
    }
    inFlight.current.add(id)
    setBusyId(id)
    setNotes(n => {
      const { [id]: _removed, ...rest } = n
      return rest
    })
    try {
      const res = await fetch('/api/stores/receiving/receive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ heat_source_id: id, stock_receipt_date: dateFor(r) }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        setNotes(n => ({ ...n, [id]: { ok: false, text: body.error ?? `Receiving failed (status ${res.status}). Nothing was added.` } }))
      } else {
        setNotes(n => ({ ...n, [id]: { ok: true, text: 'Received into stock.' } }))
      }
    } catch {
      setNotes(n => ({
        ...n,
        [id]: { ok: false, text: 'The result is uncertain. The list was reloaded; check its status before trying again.' },
      }))
    } finally {
      await mutate()
      inFlight.current.delete(id)
      setBusyId(null)
    }
  }

  const rows = data ?? []
  const returnRow = returnTargetId ? rows.find(r => r.heat_source_id === returnTargetId) : undefined
  const counts = useMemo(
    () => ({
      action: rows.filter(r => r.state === 'awaiting_action').length,
      completed: rows.filter(r => r.state !== 'awaiting_action').length,
    }),
    [rows],
  )

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rows.filter(r => {
      if ((view === 'action') !== (r.state === 'awaiting_action')) return false
      if (!q) return true
      return [r.grn_number, r.supplier_name, r.item_code, r.item_name, r.heat_no].some(v => String(v ?? '').toLowerCase().includes(q))
    })
  }, [rows, view, query])

  return (
    <div className="h-full overflow-auto bg-gray-50 p-5">
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
              <PackageCheck className="w-4 h-4 text-blue-600" aria-hidden="true" /> Raw Material Receiving
            </h2>
            <p className="text-xs text-gray-600 mt-1 leading-relaxed max-w-2xl">
              Externally tested raw material appears here heat by heat once Quality records an Approve for Use or Reject decision.
              Purchased components and job-order receipts stay in the existing GRN flow.
            </p>
          </div>
          <button
            type="button"
            onClick={() => mutate()}
            disabled={isValidating}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isValidating ? 'animate-spin' : ''}`} aria-hidden="true" /> Refresh
          </button>
        </div>

        {error ? (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4" role="alert">
            <h3 className="text-xs font-semibold text-red-900 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
              {error instanceof LoadError && error.setup ? 'Database setup is pending' : 'The receiving list could not be loaded'}
            </h3>
            <p className="text-xs text-red-800 mt-1.5 leading-relaxed">{error.message}</p>
            <p className="text-xs text-red-800 mt-1">This is not an empty list. Nothing is known about pending material until the list loads.</p>
            <button
              type="button"
              onClick={() => mutate()}
              className="mt-3 px-3 py-1.5 text-xs font-medium text-red-900 bg-white border border-red-300 rounded-lg hover:bg-red-100"
            >
              Try again
            </button>
          </div>
        ) : isLoading ? (
          <div className="bg-white border border-gray-200 rounded-xl p-6 text-xs text-gray-500" role="status">
            Loading Quality-decided heats…
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div role="group" aria-label="Receiving list view" className="inline-flex rounded-lg border border-gray-300 bg-white p-0.5">
                {([
                  { id: 'action', label: 'To action', count: counts.action },
                  { id: 'completed', label: 'Completed', count: counts.completed },
                ] as const).map(v => (
                  <button
                    key={v.id}
                    type="button"
                    aria-pressed={view === v.id}
                    onClick={() => setView(v.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                      view === v.id ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    {v.label} ({v.count})
                  </button>
                ))}
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <label htmlFor="stores-receiving-search" className="sr-only">
                  Search by GRN, supplier, item or heat number
                </label>
                <input
                  id="stores-receiving-search"
                  type="search"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder="Search GRN, supplier, item, heat"
                  className="w-72 max-w-full pl-8 pr-3 py-1.5 text-xs border border-gray-300 rounded-lg bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="bg-white border border-gray-200 rounded-xl overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200 text-left text-gray-600">
                    <th scope="col" className="w-8 px-2 py-2.5">
                      <span className="sr-only">Details</span>
                    </th>
                    {['GRN Number', 'Receipt Date', 'Supplier', 'Item Code / Name', 'Heat Number', 'Material Qty / UOM', 'Quality Decision', 'Actions'].map(h => (
                      <th key={h} scope="col" className="px-3 py-2.5 font-semibold whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-gray-500">
                        {query.trim()
                          ? 'No heats match your search.'
                          : view === 'action'
                            ? 'No Quality-decided heats are waiting for a Stores action.'
                            : 'No heats have been completed yet.'}
                      </td>
                    </tr>
                  ) : (
                    visible.map(r => {
                      const open = expanded === r.heat_source_id
                      return (
                        <Fragment key={r.heat_source_id}>
                          <tr className="border-b border-gray-100 align-top">
                            <td className="px-2 py-2.5">
                              <button
                                type="button"
                                onClick={() => setExpanded(open ? null : r.heat_source_id)}
                                aria-expanded={open}
                                aria-label={`${open ? 'Hide' : 'Show'} testing details for heat ${r.heat_no}`}
                                className="p-1 rounded text-gray-500 hover:bg-gray-100"
                              >
                                {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                              </button>
                            </td>
                            <td className="px-3 py-2.5 font-medium text-gray-900 whitespace-nowrap">{r.grn_number ?? '—'}</td>
                            <td className="px-3 py-2.5 text-gray-700 whitespace-nowrap">{formatDate(r.receipt_date)}</td>
                            <td className="px-3 py-2.5 text-gray-700">{r.supplier_name ?? '—'}</td>
                            <td className="px-3 py-2.5 text-gray-700">
                              <span className="font-medium text-gray-900">{r.item_code ?? '—'}</span>
                              {r.item_name ? <span className="block text-gray-500">{r.item_name}</span> : null}
                            </td>
                            <td className="px-3 py-2.5 font-medium text-gray-900 whitespace-nowrap">{r.heat_no}</td>
                            <td className="px-3 py-2.5 text-gray-700 whitespace-nowrap">
                              {formatQty(r.material_qty)} {r.uom ?? ''}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                  r.quality_decision === 'Approved' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                                }`}
                              >
                                {r.quality_decision === 'Approved' ? 'Approved for Use' : 'Rejected'}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              {r.action === 'receive_into_stock' ? (
                                <div className="flex flex-col gap-1.5">
                                  <div className="flex items-center gap-2">
                                    <label htmlFor={`receipt-date-${r.heat_source_id}`} className="sr-only">
                                      Stock Receipt Date for heat {r.heat_no}
                                    </label>
                                    <input
                                      id={`receipt-date-${r.heat_source_id}`}
                                      type="date"
                                      required
                                      value={dateFor(r)}
                                      min={r.min_receipt_date ?? undefined}
                                      max={r.max_receipt_date ?? undefined}
                                      onChange={e => setDates(d => ({ ...d, [r.heat_source_id]: e.target.value }))}
                                      disabled={busyId === r.heat_source_id}
                                      aria-invalid={!!dateProblem(r)}
                                      title="Stock Receipt Date: when the cleared material was actually received into usable stock"
                                      className="px-2 py-1.5 text-xs border border-gray-300 rounded-lg bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => receiveIntoStock(r)}
                                      disabled={busyId === r.heat_source_id}
                                      className="px-3 py-1.5 text-xs font-medium text-white bg-green-600 rounded-lg hover:bg-green-700 disabled:opacity-60 disabled:cursor-not-allowed"
                                    >
                                      {busyId === r.heat_source_id ? 'Receiving…' : ACTION_LABEL.receive_into_stock}
                                    </button>
                                  </div>
                                  {dateProblem(r) ? <span className="text-red-600">{dateProblem(r)}</span> : null}
                                  {notes[r.heat_source_id] ? (
                                    <span role="status" className={notes[r.heat_source_id].ok ? 'text-green-700' : 'text-red-600'}>
                                      {notes[r.heat_source_id].text}
                                    </span>
                                  ) : null}
                                </div>
                              ) : r.action === 'record_supplier_return' ? (
                                <div className="flex flex-col gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setReturnTargetId(r.heat_source_id)}
                                    className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700"
                                  >
                                    {ACTION_LABEL.record_supplier_return}
                                  </button>
                                  {notes[r.heat_source_id] ? (
                                    <span role="status" className={notes[r.heat_source_id].ok ? 'text-green-700' : 'text-red-600'}>
                                      {notes[r.heat_source_id].text}
                                    </span>
                                  ) : null}
                                </div>
                              ) : r.state === 'received' ? (
                                <span className="text-gray-700">
                                  Received into stock
                                  <span className="block text-gray-500">
                                    {formatQty(r.stock_received_qty)} {r.uom ?? ''}
                                    {r.stock_receipt_date
                                      ? ` · Stock Receipt Date ${formatDate(r.stock_receipt_date)}`
                                      : r.received_at
                                        ? ` on ${formatDate(r.received_at)}`
                                        : ''}
                                  </span>
                                  {r.received_at ? (
                                    <span className="block text-gray-500">
                                      Recorded {formatDateTime(r.received_at)}
                                      {r.received_by_name ? ` by ${r.received_by_name}` : ''}
                                    </span>
                                  ) : null}
                                </span>
                              ) : (
                                <span className="text-gray-700">
                                  Returned to supplier
                                  {r.supplier_return ? (
                                    <>
                                      <span className="block text-gray-500">
                                        {formatQty(r.supplier_return.returned_qty)} {r.supplier_return.uom ?? ''} · Return Date{' '}
                                        {formatDate(r.supplier_return.return_date)}
                                      </span>
                                      <span className="block text-gray-500">Ref: {r.supplier_return.document_reference ?? '—'}</span>
                                      <span className="block text-gray-500">
                                        Recorded {formatDateTime(r.supplier_return.recorded_at)}
                                        {r.supplier_return.recorded_by_name ? ` by ${r.supplier_return.recorded_by_name}` : ''}
                                      </span>
                                      {r.supplier_return.has_file ? (
                                        <span className="block">
                                          <a
                                            href={`/api/stores/receiving/return/${r.heat_source_id}/file?mode=view`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-blue-700 hover:underline"
                                          >
                                            View document
                                          </a>
                                          {' · '}
                                          <a
                                            href={`/api/stores/receiving/return/${r.heat_source_id}/file?mode=download`}
                                            className="text-blue-700 hover:underline"
                                          >
                                            Download
                                          </a>
                                        </span>
                                      ) : null}
                                      {r.supplier_return.last_corrected_at ? (
                                        <span className="block text-gray-500">
                                          Corrected {formatDateTime(r.supplier_return.last_corrected_at)}
                                          {r.supplier_return.last_corrected_by_name ? ` by ${r.supplier_return.last_corrected_by_name}` : ''}
                                        </span>
                                      ) : null}
                                      <button
                                        type="button"
                                        onClick={() => setCorrectTargetId(r.heat_source_id)}
                                        className="mt-1 px-2 py-1 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
                                      >
                                        Correct Return
                                      </button>
                                    </>
                                  ) : null}
                                </span>
                              )}
                            </td>
                          </tr>
                          {open ? (
                            <tr className="border-b border-gray-100 bg-gray-50">
                              <td />
                              <td colSpan={8} className="px-3 py-3">
                                <dl className="grid grid-cols-1 md:grid-cols-3 gap-x-6 gap-y-2 text-xs">
                                  <div>
                                    <dt className="text-gray-500">Quality decision by</dt>
                                    <dd className="text-gray-900">
                                      {r.decided_by_name ?? '—'} · {formatDateTime(r.decided_at)}
                                    </dd>
                                  </div>
                                  {r.quality_decision === 'Rejected' ? (
                                    <div className="md:col-span-2">
                                      <dt className="text-gray-500">Rejection reason</dt>
                                      <dd className="text-gray-900 whitespace-pre-wrap">{r.rejection_reason ?? '—'}</dd>
                                    </div>
                                  ) : null}
                                  <div>
                                    <dt className="text-gray-500">Testing lab</dt>
                                    <dd className="text-gray-900">{r.testing.testing_lab ?? '—'}</dd>
                                  </div>
                                  <div>
                                    <dt className="text-gray-500">Sample sent</dt>
                                    <dd className="text-gray-900">{formatDate(r.testing.sample_sent_date)}</dd>
                                  </div>
                                  <div>
                                    <dt className="text-gray-500">Tests requested</dt>
                                    <dd className="text-gray-900">{r.testing.tests_requested ?? '—'}</dd>
                                  </div>
                                  <div className="md:col-span-3">
                                    <dt className="text-gray-500">Laboratory reports</dt>
                                    <dd className="text-gray-900">
                                      {r.testing.reports.length === 0
                                        ? '—'
                                        : r.testing.reports
                                            .map(
                                              rep =>
                                                `${rep.report_number ?? 'No number'} (${formatDate(rep.report_date)}${rep.tests_covered ? `, ${rep.tests_covered}` : ''})`,
                                            )
                                            .join('; ')}
                                    </dd>
                                  </div>
                                </dl>
                                {r.supplier_return ? (
                                  <div className="mt-3 pt-3 border-t border-gray-200">
                                    <SupplierReturnHistoryLoader heatSourceId={r.heat_source_id} />
                                  </div>
                                ) : null}
                              </td>
                            </tr>
                          ) : null}
                        </Fragment>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4" role="status">
              <h3 className="text-xs font-semibold text-blue-900 flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5" aria-hidden="true" /> How these actions post
              </h3>
              <ul className="mt-2 space-y-1 text-xs text-blue-900 list-disc pl-5 leading-relaxed">
                <li>
                  Receive into Stock posts only the selected heat&apos;s saved Material Qty, dated by its Stock Receipt Date.
                </li>
                <li>
                  Record Supplier Return confirms the full physical return of a rejected heat. It creates a return record only and does not
                  change Current, Reserved or Available Stock.
                </li>
              </ul>
            </div>
          </>
        )}

        <StoresProductionReturns />

        {returnRow && returnRow.state === 'awaiting_action' ? (
          <SupplierReturnDialog
            key={returnRow.heat_source_id}
            row={returnRow}
            onClose={() => setReturnTargetId(null)}
            onRefresh={() => mutate()}
            onRecorded={async () => {
              const id = returnRow.heat_source_id
              setNotes(n => ({ ...n, [id]: { ok: true, text: 'Supplier return recorded.' } }))
              setReturnTargetId(null)
              await mutate()
            }}
          />
        ) : null}

        {correctTargetId ? (
          <SupplierReturnCorrectionDialog
            key={correctTargetId}
            heatSourceId={correctTargetId}
            onClose={() => setCorrectTargetId(null)}
            onSaved={async () => {
              const id = correctTargetId
              setNotes(n => ({ ...n, [id]: { ok: true, text: 'Supplier return corrected.' } }))
              await mutate()
            }}
          />
        ) : null}
      </div>
    </div>
  )
}
