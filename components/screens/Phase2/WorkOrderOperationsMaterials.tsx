'use client'

import React, { useEffect, useRef, useState } from 'react'
import useSWR from 'swr'
import { Loader2, Undo2, AlertTriangle, CheckCircle2, Eye } from 'lucide-react'
import { describeUomRule, getUomDecimals, validateQuantity } from '@/lib/inventory/stock-rules'

interface PlanLine {
  inventory_item_id: string | null
  item_code: string | null
  item_name: string | null
  planned_qty: number | null
  uom: string | null
}

type ReturnStatus = 'Awaiting Stores' | 'Sent Back for Correction' | 'Accepted' | 'Cancelled'

interface SavedReturnRow {
  id: string
  quantity: number
  status: ReturnStatus | null
  raw_status: string
  return_date: string | null
  return_date_entered: boolean
  submitted_by_name: string | null
  submitted_at: string | null
  accepted_by_name: string | null
  accepted_at: string | null
  send_back_reason: string | null
  sent_back_by_name: string | null
  sent_back_at: string | null
}

interface IssueLine {
  returns: SavedReturnRow[]
  issue_line_id: string
  line_no: number
  work_order_id: string
  inventory_item_id: string
  item_code: string | null
  item_name: string | null
  issued_qty: number
  uom: string | null
  grn_number: string | null
  heat_no: string | null
  stock_source_id: string | null
  material_issue_id: string | null
  returnable_qty: number | null
  return_blocked_reason: string | null
}

interface MaterialsResponse {
  wo_id: string
  wo_number: string | null
  plan: PlanLine[] | null
  plan_error: string | null
  issue: {
    id: string
    issue_date: string | null
    issued_by_name: string | null
    recorded_at: string | null
    returns_error: string | null
    lines: IssueLine[]
  } | null
  issue_error: string | null
  today_ist?: string
}

const fetcher = async (url: string): Promise<MaterialsResponse> => {
  const res = await fetch(url, { cache: 'no-store' })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error || 'The materials could not be loaded.')
  return json
}

const qty = (n: number | string | null | undefined) =>
  n === null || n === undefined || n === '' || !Number.isFinite(Number(n)) ? '-' : String(Number(Number(n).toFixed(3)))

function fmtIssueDate(d: string | null | undefined) {
  if (!d) return '-'
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T00:00:00`) : new Date(d)
  if (Number.isNaN(parsed.getTime())) return '-'
  return parsed.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

const TH = 'text-left px-3 py-2 font-semibold text-gray-600 whitespace-nowrap'

// Codes after which the shown eligibility (returnable quantity / source) may be out of date and must be re-read.
const REFRESH_CODES = new Set(['QUANTITY', 'NOT_FOUND', 'CONNECTION'])

function SectionError({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2 px-3 py-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded" role="alert">
      <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
      <span>{message}</span>
    </div>
  )
}

function MaterialCell({ code, name }: { code: string | null; name: string | null }) {
  return (
    <div>
      <div className="font-medium text-blue-700">{code ?? '-'}</div>
      <div className="text-gray-500">{name ?? '-'}</div>
    </div>
  )
}

function fmtDateTime(d: string | null | undefined) {
  if (!d) return '-'
  const parsed = new Date(d)
  if (Number.isNaN(parsed.getTime())) return '-'
  return parsed.toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata',
  })
}

const STATUS_STYLE: Record<ReturnStatus, string> = {
  'Awaiting Stores': 'bg-amber-50 text-amber-800 border-amber-200',
  'Sent Back for Correction': 'bg-red-50 text-red-700 border-red-200',
  Accepted: 'bg-green-50 text-green-700 border-green-200',
  Cancelled: 'bg-gray-100 text-gray-600 border-gray-200',
}

function StatusBadge({ status, raw }: { status: ReturnStatus | null; raw: string }) {
  return (
    <span
      className={`inline-block px-2 py-0.5 text-[11px] font-medium border rounded whitespace-nowrap ${
        status ? STATUS_STYLE[status] : 'bg-gray-100 text-gray-600 border-gray-200'
      }`}
    >
      {status ?? `Unknown status${raw ? ` (${raw})` : ''}`}
    </span>
  )
}

/** Saved returns of ONE issued line, one entry each, in the order they were submitted. */
function ReturnsUnderLine({
  returns,
  uom,
  onView,
  onCorrect,
  onCancel,
}: {
  returns: SavedReturnRow[]
  uom: string | null
  onView: (returnId: string) => void
  onCorrect: (returnId: string) => void
  onCancel: (returnId: string) => void
}) {
  return (
    <table className="w-full text-xs">
      <thead>
        <tr className="border-b border-blue-100">
          <th className={TH}>Return Qty/UOM</th>
          <th className={TH}>Return Date</th>
          <th className={TH}>Status</th>
          <th className={TH}>Action</th>
        </tr>
      </thead>
      <tbody>
        {returns.map(r => (
          <tr key={r.id} className="border-b border-blue-50 last:border-0 align-top">
            <td className="px-3 py-2 font-semibold text-gray-800 whitespace-nowrap">
              {qty(r.quantity)} <span className="font-normal text-gray-500">{uom ?? ''}</span>
            </td>
            <td className="px-3 py-2 text-gray-600 whitespace-nowrap">{fmtIssueDate(r.return_date)}</td>
            <td className="px-3 py-2">
              <StatusBadge status={r.status} raw={r.raw_status} />
              {r.status === 'Sent Back for Correction' && (
                <p className="mt-1 text-[11px] text-red-700 max-w-xs whitespace-pre-wrap break-words">
                  Stores&apos; reason: {r.send_back_reason ?? 'No reason saved.'}
                </p>
              )}
            </td>
            <td className="px-3 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onView(r.id)}
                  className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-blue-400 text-blue-600 rounded hover:bg-blue-50 whitespace-nowrap"
                >
                  <Eye className="w-3 h-3" /> View
                </button>
                {r.status === 'Sent Back for Correction' && (
                  <button
                    type="button"
                    onClick={() => onCorrect(r.id)}
                    className="px-2 py-1 text-[11px] font-medium border border-amber-500 text-amber-700 rounded hover:bg-amber-50 whitespace-nowrap"
                  >
                    Correct Return
                  </button>
                )}
                {(r.status === 'Awaiting Stores' || r.status === 'Sent Back for Correction') && (
                  <button
                    type="button"
                    onClick={() => onCancel(r.id)}
                    className="px-2 py-1 text-[11px] font-medium border border-red-400 text-red-700 rounded hover:bg-red-50 whitespace-nowrap"
                  >
                    Cancel Return
                  </button>
                )}
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

interface HistoryEntry {
  key: string
  event_type: string
  previous_status: string | null
  new_status: string | null
  reason: string | null
  quantity: number | null
  return_date: string | null
  previous_quantity?: number | null
  previous_return_date?: string | null
  acted_by_name: string | null
  acted_at: string | null
  derived: boolean
}

interface ReturnDetail {
  today_ist?: string
  correction?: {
    max_qty: number | null
    error: string | null
    submission_version: number | null
    sent_back_at: string | null
    saved_return_date: string
  }
  return: {
    id: string
    wo_number: string | null
    item_code: string | null
    item_name: string | null
    original_issue_qty: number | null
    uom: string | null
    issue_date: string | null
    grn_number: string | null
    heat_no: string | null
    quantity: number
    return_date: string | null
    return_date_entered: boolean
    status: ReturnStatus | null
    raw_status: string
    submitted_by_name: string | null
    submitted_at: string | null
    accepted_by_name: string | null
    accepted_at: string | null
    send_back_reason: string | null
    sent_back_by_name: string | null
    sent_back_at: string | null
    cancellation_reason?: string | null
    cancelled_by_name?: string | null
    cancelled_at?: string | null
    source_error: string | null
  }
  history: HistoryEntry[] | null
  history_error: string | null
}

const detailFetcher = async (url: string): Promise<ReturnDetail> => {
  const res = await fetch(url, { cache: 'no-store' })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error || 'The return could not be loaded.')
  return json
}

/** Read-only View + History of one saved return. Opening it reads saved records only; it creates nothing. */
function ReturnDetailsDialog({ workOrderId, returnId, onClose }: { workOrderId: string; returnId: string; onClose: () => void }) {
  const { data, error, isLoading, mutate } = useSWR<ReturnDetail>(
    `/api/work-orders/${workOrderId}/operations-materials/return/${returnId}`,
    detailFetcher,
    { revalidateOnFocus: false, shouldRetryOnError: false },
  )
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    dialogRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const r = data?.return
  const field = (label: string, value: React.ReactNode) => (
    <div>
      <dt className="text-gray-500">{label}</dt>
      <dd className="font-medium text-gray-900 break-words">{value}</dd>
    </div>
  )

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="return-details-title">
      <div ref={dialogRef} tabIndex={-1} className="bg-white rounded-xl shadow-2xl w-full max-w-2xl p-5 max-h-[90vh] overflow-y-auto focus:outline-none">
        <h3 id="return-details-title" className="text-sm font-bold text-gray-900 mb-4">Return Details</h3>

        {isLoading || (!data && !error) ? (
          <div className="flex items-center justify-center py-10">
            <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
            <span className="ml-2 text-sm text-gray-500">Loading return...</span>
          </div>
        ) : error || !r ? (
          <div className="space-y-3">
            <SectionError message={(error as Error | undefined)?.message ?? 'The return could not be loaded.'} />
            <button type="button" onClick={() => { void mutate() }} className="px-3 py-1.5 text-xs border border-gray-300 rounded hover:bg-gray-50">
              Try again
            </button>
          </div>
        ) : (
          <>
            {r.source_error && <div className="mb-3"><SectionError message={r.source_error} /></div>}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
              {field('Work Order', r.wo_number ?? '-')}
              {field('Material', `${r.item_code ?? '-'} - ${r.item_name ?? '-'}`)}
              {field('Original Issue', `${qty(r.original_issue_qty)} ${r.uom ?? ''}`.trim())}
              {field('Issue Date', fmtIssueDate(r.issue_date))}
              {field('GRN Number', r.grn_number ?? '-')}
              {field('Heat Number', r.heat_no ?? '-')}
              {field('Return Qty/UOM', `${qty(r.quantity)} ${r.uom ?? ''}`.trim())}
              {field(
                'Return Date',
                <>
                  {fmtIssueDate(r.return_date)}
                  {!r.return_date_entered && <span className="block font-normal text-[11px] text-gray-500">Submission date (this older return has no entered date)</span>}
                </>,
              )}
              {field('Status', <StatusBadge status={r.status} raw={r.raw_status} />)}
              {field('Submitted By', r.submitted_by_name ?? '-')}
              {field('Submitted At', fmtDateTime(r.submitted_at))}
              {r.status === 'Accepted' && field('Accepted By', r.accepted_by_name ?? '-')}
              {r.status === 'Accepted' && field('Accepted At', fmtDateTime(r.accepted_at))}
              {r.status === 'Sent Back for Correction' && field('Stores\u2019 Reason', <span className="whitespace-pre-wrap">{r.send_back_reason ?? 'No reason saved.'}</span>)}
              {r.status === 'Cancelled' && field('Cancelled By', r.cancelled_by_name ?? '-')}
              {r.status === 'Cancelled' && field('Cancelled At', fmtDateTime(r.cancelled_at))}
              {r.status === 'Cancelled' && field('Cancellation Reason', <span className="whitespace-pre-wrap">{r.cancellation_reason ?? 'No reason saved.'}</span>)}
            </dl>

            <h4 className="text-xs font-bold text-blue-700 uppercase tracking-wide mt-6 mb-2">History</h4>
            {data?.history_error ? (
              <SectionError message={data.history_error} />
            ) : !data?.history || data.history.length === 0 ? (
              <p className="text-xs text-gray-500">No History entries are saved for this return.</p>
            ) : (
              <ol className="space-y-2">
                {data.history.map(h => (
                  <li key={h.key} className="border border-gray-200 rounded px-3 py-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-gray-900">{h.event_type}</span>
                      <span className="text-gray-500">{fmtDateTime(h.acted_at)} - {h.acted_by_name ?? 'User not recorded'}</span>
                    </div>
                    {(h.previous_status || h.new_status) && (
                      <p className="text-gray-600 mt-0.5">{h.previous_status ?? '-'} {'\u2192'} {h.new_status ?? '-'}</p>
                    )}
                    {h.quantity !== null && h.previous_quantity !== null && h.previous_quantity !== undefined ? (
                      <p className="text-gray-600 mt-0.5">
                        Return Qty: {qty(h.previous_quantity)} {'\u2192'} {qty(h.quantity)} {r.uom ?? ''}
                        {h.return_date ? ` - Return Date: ${h.previous_return_date ? `${fmtIssueDate(h.previous_return_date)} \u2192 ` : ''}${fmtIssueDate(h.return_date)}` : ''}
                      </p>
                    ) : (
                      h.quantity !== null && (
                        <p className="text-gray-600 mt-0.5">
                          Return Qty: {qty(h.quantity)} {r.uom ?? ''}{h.return_date ? ` - Return Date: ${fmtIssueDate(h.return_date)}` : ''}
                        </p>
                      )
                    )}
                    {h.reason && <p className="text-gray-700 mt-0.5 whitespace-pre-wrap break-words">Reason: {h.reason}</p>}
                    {h.derived && <p className="text-[11px] text-gray-400 mt-0.5">Taken from the saved return record.</p>}
                  </li>
                ))}
              </ol>
            )}
          </>
        )}

        <div className="flex justify-end mt-5">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm border border-gray-300 rounded hover:bg-gray-50">
            Close
          </button>
        </div>
      </div>
    </div>
  )
}

type SavedReturn = { quantity: number; return_date: string | null }

/**
 * Return Unused Material popup. Everything about the source (WO, material, original issue, GRN, Heat, UOM, Issue Date) is read-only and
 * comes from the saved issue line; only Return Qty and Return Date are entered. Opening, typing, changing the date and Cancel save
 * nothing. Submit Return is the only action that records anything, and the server re-checks every rule against the saved records.
 */
function ReturnUnusedMaterialDialog({
  workOrderId,
  woNumber,
  line,
  issueDate,
  today,
  onClose,
  onSaved,
  onRefresh,
}: {
  workOrderId: string
  woNumber: string | null
  line: IssueLine
  issueDate: string | null
  today: string
  onClose: () => void
  onSaved: (alreadySubmitted: boolean, saved: SavedReturn | null) => void
  onRefresh: () => void
}) {
  const [qtyText, setQtyText] = useState('')
  const [returnDate, setReturnDate] = useState(today)
  const [qtyError, setQtyError] = useState<string | null>(null)
  const [dateError, setDateError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  // One key per submission attempt: a double click, retry or lost response is the same return, never a second one.
  // It is replaced only after the server has definitively refused the attempt.
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID())
  const inFlight = useRef(false)
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    dialogRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !inFlight.current) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const decimals = getUomDecimals(line.uom, null)
  const maxReturnable = line.returnable_qty ?? 0

  const validate = () => {
    let ok = true
    const check = validateQuantity(qtyText, decimals, 'Return Qty', line.uom)
    if (!check.ok) {
      setQtyError(check.error)
      ok = false
    } else if (check.value <= 0) {
      setQtyError('Return Qty must be greater than zero.')
      ok = false
    } else if (check.value > maxReturnable + 1e-9) {
      setQtyError(`Return Qty cannot be more than ${qty(maxReturnable)} ${line.uom ?? ''} - the quantity still returnable from this issue.`.replace('  ', ' '))
      ok = false
    } else {
      setQtyError(null)
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(returnDate)) {
      setDateError('Return Date is required.')
      ok = false
    } else if (returnDate > today) {
      setDateError('Return Date cannot be in the future.')
      ok = false
    } else if (issueDate && returnDate < issueDate.slice(0, 10)) {
      setDateError(`Return Date cannot be earlier than the Issue Date (${fmtIssueDate(issueDate)}).`)
      ok = false
    } else {
      setDateError(null)
    }
    return ok
  }

  const recoverSavedResult = async (): Promise<'found' | 'not_found' | 'unknown'> => {
    try {
      const res = await fetch(
        `/api/work-orders/${workOrderId}/operations-materials/return?request_key=${encodeURIComponent(requestKey)}`,
        { cache: 'no-store' },
      )
      const body = await res.json().catch(() => null)
      if (!res.ok) return 'unknown'
      if (body?.found) {
        onSaved(true, { quantity: Number(body.return?.quantity), return_date: body.return?.return_date ?? null })
        return 'found'
      }
      return 'not_found'
    } catch {
      return 'unknown'
    }
  }

  const submit = async () => {
    if (inFlight.current) return
    setSubmitError(null)
    if (!validate()) return
    inFlight.current = true
    setSaving(true)
    try {
      let res: Response
      try {
        res = await fetch(`/api/work-orders/${workOrderId}/operations-materials/return`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            issue_line_id: line.issue_line_id,
            quantity: qtyText.trim(),
            return_date: returnDate,
            request_key: requestKey,
          }),
        })
      } catch {
        // The outcome is uncertain: look up what was saved for this exact submission before offering another attempt.
        const outcome = await recoverSavedResult()
        if (outcome === 'found') return
        setSubmitError(
          outcome === 'not_found'
            ? 'The connection was lost and nothing was saved for this entry. You can submit again.'
            : 'The connection was lost and the result could not be confirmed. Submitting again is safe - the same entry is never saved twice.',
        )
        return
      }

      const body = await res.json().catch(() => null)
      if (res.ok) {
        onSaved(body?.already_submitted === true, {
          quantity: Number(body?.return?.quantity),
          return_date: body?.return?.return_date ?? null,
        })
        return
      }

      if (res.status >= 500 && !body?.code) {
        // Server-side failure with no definite answer: check what was saved before reporting anything.
        const outcome = await recoverSavedResult()
        if (outcome === 'found') return
        setSubmitError(body?.error || `Submit Return failed (${res.status}). Nothing was saved.`)
        return
      }

      if (body?.code === 'QUANTITY') setQtyError(body.error)
      else if (body?.code === 'DATE') setDateError(body.error)
      else setSubmitError(body?.error || `Submit Return failed (${res.status}). Nothing was saved.`)
      // Definitive refusal: nothing was saved, so the next attempt is a new submission. Entered values are kept.
      setRequestKey(crypto.randomUUID())
      if (body?.code && REFRESH_CODES.has(body.code)) onRefresh()
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  const inputClass = (hasError: boolean) =>
    `w-full px-3 py-2 text-sm border rounded bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-400 ${
      hasError ? 'border-red-400' : 'border-gray-300'
    }`

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="return-unused-title">
      <div ref={dialogRef} tabIndex={-1} className="bg-white rounded-xl shadow-2xl w-full max-w-lg p-5 max-h-[90vh] overflow-y-auto focus:outline-none">
        <h3 id="return-unused-title" className="text-sm font-bold text-gray-900 mb-1">Return Unused Material</h3>
        <p className="text-xs text-gray-500 mb-4">
          Hand unused, reusable material back to Stores. This is not for scrap, rejected material or supplier returns. Nothing is saved
          until you click Submit Return.
        </p>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
          <div>
            <dt className="text-gray-500">Work Order</dt>
            <dd className="font-medium text-gray-900">{woNumber ?? '-'}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Material</dt>
            <dd className="font-medium text-gray-900">{line.item_code ?? '-'} - {line.item_name ?? '-'}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Original Issue</dt>
            <dd className="font-medium text-gray-900">{qty(line.issued_qty)} {line.uom ?? ''}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Issue Date</dt>
            <dd className="font-medium text-gray-900">{fmtIssueDate(issueDate)}</dd>
          </div>
          <div>
            <dt className="text-gray-500">GRN Number</dt>
            <dd className="font-medium text-gray-900">{line.grn_number ?? '-'}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Heat Number</dt>
            <dd className="font-medium text-gray-900">{line.heat_no ?? '-'}</dd>
          </div>
        </dl>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="return-qty" className="block text-xs font-medium text-gray-700 mb-1">Return Qty</label>
            <div className="flex items-center gap-2">
              <input
                id="return-qty"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={qtyText}
                disabled={saving}
                onChange={e => { setQtyText(e.target.value); setQtyError(null); setSubmitError(null) }}
                aria-invalid={!!qtyError}
                aria-describedby="return-qty-help"
                className={inputClass(!!qtyError)}
              />
              <span className="text-xs font-medium text-gray-700 whitespace-nowrap" aria-label="Unit of measure">{line.uom ?? ''}</span>
            </div>
            <p id="return-qty-help" className="text-[11px] text-gray-500 mt-1">
              Up to {qty(maxReturnable)} {line.uom ?? ''} can still be returned from this issue ({describeUomRule(decimals)}).
            </p>
            {qtyError && <p role="alert" className="text-[11px] text-red-700 mt-1">{qtyError}</p>}
          </div>
          <div>
            <label htmlFor="return-date" className="block text-xs font-medium text-gray-700 mb-1">Return Date</label>
            <input
              id="return-date"
              type="date"
              value={returnDate}
              min={issueDate ? issueDate.slice(0, 10) : undefined}
              max={today}
              disabled={saving}
              onChange={e => { setReturnDate(e.target.value); setDateError(null); setSubmitError(null) }}
              aria-invalid={!!dateError}
              className={inputClass(!!dateError)}
            />
            <p className="text-[11px] text-gray-500 mt-1">The actual date the material was handed back.</p>
            {dateError && <p role="alert" className="text-[11px] text-red-700 mt-1">{dateError}</p>}
          </div>
        </div>

        {submitError && (
          <p role="alert" className="mt-4 text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">{submitError}</p>
        )}

        <div className="flex justify-end gap-2 mt-5">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 text-sm border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={saving}
            className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {saving ? 'Submitting...' : 'Submit Return'}
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * Correct Return popup, step 1: reads the SAME saved return fresh (never from the list that may be out of date) every time it opens,
 * so reopening always shows saved values. Nothing here saves anything.
 */
function CorrectReturnDialog({
  workOrderId,
  returnId,
  onClose,
  onSaved,
  onRefresh,
}: {
  workOrderId: string
  returnId: string
  onClose: () => void
  onSaved: (alreadyResubmitted: boolean, saved: SavedReturn | null) => void
  onRefresh: () => void
}) {
  // A new key per open so the popup never starts from a cached copy of an earlier open.
  const [openNonce] = useState(() => crypto.randomUUID())
  const { data, error, isLoading, mutate } = useSWR<ReturnDetail>(
    `/api/work-orders/${workOrderId}/operations-materials/return/${returnId}?open=${openNonce}`,
    detailFetcher,
    { revalidateOnFocus: false, revalidateOnReconnect: false, shouldRetryOnError: false },
  )
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    dialogRef.current?.focus()
  }, [])

  const shell = (children: React.ReactNode) => (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="correct-return-title">
      <div ref={dialogRef} tabIndex={-1} className="bg-white rounded-xl shadow-2xl w-full max-w-lg p-5 max-h-[90vh] overflow-y-auto focus:outline-none">
        <h3 id="correct-return-title" className="text-sm font-bold text-gray-900 mb-1">Correct Return</h3>
        {children}
      </div>
    </div>
  )

  if (isLoading || (!data && !error)) {
    return shell(
      <div className="flex items-center justify-center py-10">
        <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
        <span className="ml-2 text-sm text-gray-500">Loading return...</span>
      </div>,
    )
  }
  if (error || !data?.return || !data.correction) {
    return shell(
      <div className="space-y-3 mt-3">
        <SectionError message={(error as Error | undefined)?.message ?? 'The return could not be loaded.'} />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => { void mutate() }} className="px-3 py-1.5 text-xs border border-gray-300 rounded hover:bg-gray-50">
            Try again
          </button>
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-xs border border-gray-300 rounded hover:bg-gray-50">
            Close
          </button>
        </div>
      </div>,
    )
  }

  return (
    <CorrectReturnForm
      workOrderId={workOrderId}
      detail={data}
      shell={shell}
      onClose={onClose}
      onSaved={onSaved}
      onRefresh={onRefresh}
    />
  )
}

/** Correct Return popup, step 2: the saved values are loaded; only Return Qty and Return Date are editable. */
function CorrectReturnForm({
  workOrderId,
  detail,
  shell,
  onClose,
  onSaved,
  onRefresh,
}: {
  workOrderId: string
  detail: ReturnDetail
  shell: (children: React.ReactNode) => React.ReactElement
  onClose: () => void
  onSaved: (alreadyResubmitted: boolean, saved: SavedReturn | null) => void
  onRefresh: () => void
}) {
  const r = detail.return
  const correction = detail.correction!
  const today = detail.today_ist ?? new Date().toISOString().slice(0, 10)
  const issueDate = r.issue_date ? r.issue_date.slice(0, 10) : null

  // Prefilled from the saved values, not from today. Edits stay local until Resubmit Return.
  const [qtyText, setQtyText] = useState(() => String(Number(Number(r.quantity).toFixed(3))))
  const [returnDate, setReturnDate] = useState(correction.saved_return_date)
  const [qtyError, setQtyError] = useState<string | null>(null)
  const [dateError, setDateError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  // One key per resubmission attempt: a double click, retry or lost response is the same resubmission. Replaced only after a definite refusal.
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID())
  const inFlight = useRef(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !inFlight.current) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const decimals = getUomDecimals(r.uom, null)
  const maxQty = correction.max_qty
  const stillSentBack = r.status === 'Sent Back for Correction'
  const canResubmit =
    stillSentBack &&
    !correction.error &&
    maxQty !== null &&
    correction.submission_version !== null &&
    !!correction.sent_back_at &&
    !r.source_error &&
    !!r.uom

  const validate = () => {
    let ok = true
    const check = validateQuantity(qtyText, decimals, 'Return Qty', r.uom)
    if (!check.ok) {
      setQtyError(check.error)
      ok = false
    } else if (check.value <= 0) {
      setQtyError('Return Qty must be greater than zero.')
      ok = false
    } else if (maxQty !== null && check.value > maxQty + 1e-9) {
      setQtyError(`Return Qty cannot be more than ${qty(maxQty)} ${r.uom ?? ''} - what this issue can still return, not counting this return's current quantity.`.replace('  ', ' '))
      ok = false
    } else {
      setQtyError(null)
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(returnDate)) {
      setDateError('Return Date is required.')
      ok = false
    } else if (returnDate > today) {
      setDateError('Return Date cannot be in the future.')
      ok = false
    } else if (issueDate && returnDate < issueDate) {
      setDateError(`Return Date cannot be earlier than the Issue Date (${fmtIssueDate(issueDate)}).`)
      ok = false
    } else {
      setDateError(null)
    }
    return ok
  }

  // After a lost response: read the same return again and see whether THIS resubmission was saved.
  const recoverSavedResult = async (enteredQty: number): Promise<'found' | 'not_found' | 'unknown'> => {
    try {
      const res = await fetch(`/api/work-orders/${workOrderId}/operations-materials/return/${r.id}`, { cache: 'no-store' })
      const body: ReturnDetail | null = await res.json().catch(() => null)
      if (!res.ok || !body?.return) return 'unknown'
      const now = body.return
      const version = body.correction?.submission_version
      if (now.status === 'Sent Back for Correction' && version === correction.submission_version) return 'not_found'
      if (
        now.status === 'Awaiting Stores' &&
        typeof version === 'number' &&
        typeof correction.submission_version === 'number' &&
        version === correction.submission_version + 1 &&
        Math.abs(Number(now.quantity) - enteredQty) < 1e-9 &&
        String(now.return_date ?? '').slice(0, 10) === returnDate
      ) {
        onSaved(true, { quantity: Number(now.quantity), return_date: now.return_date })
        return 'found'
      }
      return 'unknown'
    } catch {
      return 'unknown'
    }
  }

  const submit = async () => {
    if (inFlight.current || !canResubmit) return
    setSubmitError(null)
    if (!validate()) return
    const entered = validateQuantity(qtyText, decimals, 'Return Qty', r.uom)
    const enteredQty = entered.ok ? entered.value : NaN
    inFlight.current = true
    setSaving(true)
    try {
      let res: Response
      try {
        res = await fetch(`/api/work-orders/${workOrderId}/operations-materials/return/${r.id}/correct`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            quantity: qtyText.trim(),
            return_date: returnDate,
            request_key: requestKey,
            expected_version: correction.submission_version,
            expected_quantity: r.quantity,
            expected_return_date: correction.saved_return_date,
            expected_sent_back_at: correction.sent_back_at,
          }),
        })
      } catch {
        const outcome = await recoverSavedResult(enteredQty)
        if (outcome === 'found') return
        setSubmitError(
          outcome === 'not_found'
            ? 'The connection was lost and nothing was saved for this correction. You can resubmit again.'
            : 'The connection was lost and the result could not be confirmed. Resubmitting again is safe - the same correction is never saved twice.',
        )
        return
      }

      const body = await res.json().catch(() => null)
      if (res.ok) {
        onSaved(body?.already_resubmitted === true, {
          quantity: Number(body?.return?.quantity),
          return_date: body?.return?.return_date ?? null,
        })
        return
      }

      if (res.status >= 500 && !body?.code) {
        const outcome = await recoverSavedResult(enteredQty)
        if (outcome === 'found') return
        setSubmitError(body?.error || `Resubmit Return failed (${res.status}). Nothing was saved.`)
        return
      }

      if (body?.code === 'QUANTITY') setQtyError(body.error)
      else if (body?.code === 'DATE') setDateError(body.error)
      else setSubmitError(body?.error || `Resubmit Return failed (${res.status}). Nothing was saved.`)
      // Definite refusal: nothing was saved. Entered values are kept; the next attempt is a new request.
      setRequestKey(crypto.randomUUID())
      if (body?.code && (REFRESH_CODES.has(body.code) || body.code === 'STALE' || body.code === 'STATUS')) onRefresh()
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  const inputClass = (hasError: boolean) =>
    `w-full px-3 py-2 text-sm border rounded bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-400 ${
      hasError ? 'border-red-400' : 'border-gray-300'
    }`
  const field = (label: string, value: React.ReactNode) => (
    <div>
      <dt className="text-gray-500">{label}</dt>
      <dd className="font-medium text-gray-900 break-words">{value}</dd>
    </div>
  )

  return shell(
    <>
      <p className="text-xs text-gray-500 mb-4">
        Correct the Return Qty or Return Date Stores asked for, then resubmit the same return. Nothing is saved until you click Resubmit
        Return.
      </p>

      {r.source_error && <div className="mb-3"><SectionError message={r.source_error} /></div>}
      {!stillSentBack && (
        <div className="mb-3">
          <SectionError message={`This return is now ${r.status ?? r.raw_status}, not Sent Back for Correction, so it can no longer be corrected here. Close this popup to see the latest.`} />
        </div>
      )}
      {stillSentBack && correction.error && <div className="mb-3"><SectionError message={correction.error} /></div>}
      {stillSentBack && !correction.error && (correction.submission_version === null || !correction.sent_back_at) && (
        <div className="mb-3"><SectionError message="The saved send-back details of this return could not be read, so it cannot be resubmitted. Nothing was saved." /></div>
      )}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
        {field('Work Order', r.wo_number ?? '-')}
        {field('Material', `${r.item_code ?? '-'} - ${r.item_name ?? '-'}`)}
        {field('Original Issue', `${qty(r.original_issue_qty)} ${r.uom ?? ''}`.trim())}
        {field('Issue Date', fmtIssueDate(r.issue_date))}
        {field('GRN Number', r.grn_number ?? '-')}
        {field('Heat Number', r.heat_no ?? '-')}
      </dl>
      <div className="mt-3 text-xs">
        <p className="text-gray-500">Stores&apos; Reason</p>
        <p className="font-medium text-red-700 whitespace-pre-wrap break-words">{r.send_back_reason ?? 'No reason saved.'}</p>
      </div>

      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="correct-return-qty" className="block text-xs font-medium text-gray-700 mb-1">Return Qty</label>
          <div className="flex items-center gap-2">
            <input
              id="correct-return-qty"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={qtyText}
              disabled={saving || !canResubmit}
              onChange={e => { setQtyText(e.target.value); setQtyError(null); setSubmitError(null) }}
              aria-invalid={!!qtyError}
              aria-describedby="correct-return-qty-help"
              className={inputClass(!!qtyError)}
            />
            <span className="text-xs font-medium text-gray-700 whitespace-nowrap" aria-label="Unit of measure">{r.uom ?? ''}</span>
          </div>
          <p id="correct-return-qty-help" className="text-[11px] text-gray-500 mt-1">
            {maxQty !== null ? `Up to ${qty(maxQty)} ${r.uom ?? ''} can be returned from this issue. ` : ''}({describeUomRule(decimals)})
          </p>
          {qtyError && <p role="alert" className="text-[11px] text-red-700 mt-1">{qtyError}</p>}
        </div>
        <div>
          <label htmlFor="correct-return-date" className="block text-xs font-medium text-gray-700 mb-1">Return Date</label>
          <input
            id="correct-return-date"
            type="date"
            value={returnDate}
            min={issueDate ?? undefined}
            max={today}
            disabled={saving || !canResubmit}
            onChange={e => { setReturnDate(e.target.value); setDateError(null); setSubmitError(null) }}
            aria-invalid={!!dateError}
            className={inputClass(!!dateError)}
          />
          <p className="text-[11px] text-gray-500 mt-1">The actual date the material was handed back.</p>
          {dateError && <p role="alert" className="text-[11px] text-red-700 mt-1">{dateError}</p>}
        </div>
      </div>

      {submitError && (
        <p role="alert" className="mt-4 text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">{submitError}</p>
      )}

      <div className="flex justify-end gap-2 mt-5">
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className="px-4 py-2 text-sm border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-60"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={submit}
          disabled={saving || !canResubmit}
          className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {saving ? 'Resubmitting...' : 'Resubmit Return'}
        </button>
      </div>
    </>,
  )
}

const CANCEL_REASON_MAX = 1000

/**
 * Cancel Return popup: reads the SAME saved return fresh every time it opens. Nothing is saved until Cancel Return is confirmed, and
 * confirming saves only the Cancelled status, reason, user, time and History entry - no stock, reservation or Stock History changes.
 */
function CancelReturnDialog({
  workOrderId,
  returnId,
  onClose,
  onSaved,
  onRefresh,
}: {
  workOrderId: string
  returnId: string
  onClose: () => void
  onSaved: (alreadyCancelled: boolean) => void
  onRefresh: () => void
}) {
  const [openNonce] = useState(() => crypto.randomUUID())
  const { data, error, isLoading, mutate } = useSWR<ReturnDetail>(
    `/api/work-orders/${workOrderId}/operations-materials/return/${returnId}?open=${openNonce}`,
    detailFetcher,
    { revalidateOnFocus: false, revalidateOnReconnect: false, shouldRetryOnError: false },
  )
  const dialogRef = useRef<HTMLDivElement>(null)
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  // One key per cancellation attempt: a double click, retry or lost response is the same cancellation. Replaced only after a definite refusal.
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID())
  const inFlight = useRef(false)

  useEffect(() => {
    dialogRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !inFlight.current) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const shell = (children: React.ReactNode) => (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="cancel-return-title">
      <div ref={dialogRef} tabIndex={-1} className="bg-white rounded-xl shadow-2xl w-full max-w-lg p-5 max-h-[90vh] overflow-y-auto focus:outline-none">
        <h3 id="cancel-return-title" className="text-sm font-bold text-gray-900 mb-1">Cancel Return</h3>
        {children}
      </div>
    </div>
  )

  if (isLoading || (!data && !error)) {
    return shell(
      <div className="flex items-center justify-center py-10">
        <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
        <span className="ml-2 text-sm text-gray-500">Loading return...</span>
      </div>,
    )
  }
  if (error || !data?.return || !data.correction) {
    return shell(
      <div className="space-y-3 mt-3">
        <SectionError message={(error as Error | undefined)?.message ?? 'The return could not be loaded.'} />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => { void mutate() }} className="px-3 py-1.5 text-xs border border-gray-300 rounded hover:bg-gray-50">
            Try again
          </button>
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-xs border border-gray-300 rounded hover:bg-gray-50">
            Close
          </button>
        </div>
      </div>,
    )
  }

  const r = data.return
  const correction = data.correction
  const cancellable = r.status === 'Awaiting Stores' || r.status === 'Sent Back for Correction'
  const canConfirm = cancellable && correction.submission_version !== null && !saving

  const field = (label: string, value: React.ReactNode) => (
    <div>
      <dt className="text-gray-500">{label}</dt>
      <dd className="font-medium text-gray-900 break-words">{value}</dd>
    </div>
  )

  // After a lost response: read the same return again and see whether THIS cancellation was saved.
  const recoverSavedResult = async (): Promise<'found' | 'not_found' | 'unknown'> => {
    try {
      const res = await fetch(`/api/work-orders/${workOrderId}/operations-materials/return/${r.id}`, { cache: 'no-store' })
      const body: ReturnDetail | null = await res.json().catch(() => null)
      if (!res.ok || !body?.return) return 'unknown'
      const now = body.return
      if (now.status === 'Cancelled' && now.cancellation_reason === reason.trim()) {
        onSaved(true)
        return 'found'
      }
      if (now.status === r.status && body.correction?.submission_version === correction.submission_version) return 'not_found'
      return 'unknown'
    } catch {
      return 'unknown'
    }
  }

  const submit = async () => {
    if (inFlight.current || !canConfirm) return
    setSubmitError(null)
    const trimmed = reason.trim()
    if (!trimmed) {
      setReasonError('Cancellation Reason is required.')
      return
    }
    if (trimmed.length > CANCEL_REASON_MAX) {
      setReasonError(`Cancellation Reason cannot be longer than ${CANCEL_REASON_MAX} characters.`)
      return
    }
    inFlight.current = true
    setSaving(true)
    try {
      let res: Response
      try {
        res = await fetch(`/api/work-orders/${workOrderId}/operations-materials/return/${r.id}/cancel`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reason: trimmed,
            request_key: requestKey,
            expected_status: r.status,
            expected_version: correction.submission_version,
            expected_quantity: r.quantity,
            expected_return_date: correction.saved_return_date,
            expected_sent_back_at: correction.sent_back_at,
          }),
        })
      } catch {
        const outcome = await recoverSavedResult()
        if (outcome === 'found') return
        setSubmitError(
          outcome === 'not_found'
            ? 'The connection was lost and nothing was saved for this cancellation. You can cancel again.'
            : 'The connection was lost and the result could not be confirmed. Cancelling again is safe - the same cancellation is never saved twice.',
        )
        return
      }

      const body = await res.json().catch(() => null)
      if (res.ok) {
        onSaved(body?.already_cancelled === true)
        return
      }

      if (res.status >= 500 && !body?.code) {
        const outcome = await recoverSavedResult()
        if (outcome === 'found') return
        setSubmitError(body?.error || `Cancel Return failed (${res.status}). Nothing was saved.`)
        return
      }

      if (body?.code === 'REASON') setReasonError(body.error)
      else setSubmitError(body?.error || `Cancel Return failed (${res.status}). Nothing was saved.`)
      // Definite refusal: nothing was saved. The entered reason is kept; the next attempt is a new request.
      setRequestKey(crypto.randomUUID())
      if (body?.code && (REFRESH_CODES.has(body.code) || body.code === 'STALE' || body.code === 'STATUS')) onRefresh()
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  return shell(
    <>
      <p className="text-xs text-gray-500 mb-4">
        Use this only when the material of this return has NOT actually been handed back to Stores. Nothing is saved until you confirm.
        Stock and reservations are not changed - the material stays reserved to this Work Order.
      </p>

      {r.source_error && <div className="mb-3"><SectionError message={r.source_error} /></div>}
      {!cancellable && (
        <div className="mb-3">
          <SectionError message={`This return is now ${r.status ?? r.raw_status}, so it can no longer be cancelled. Close this popup to see the latest.`} />
        </div>
      )}
      {cancellable && correction.submission_version === null && (
        <div className="mb-3"><SectionError message="The saved details of this return could not be read, so it cannot be cancelled. Nothing was saved." /></div>
      )}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
        {field('Work Order', r.wo_number ?? '-')}
        {field('Material', `${r.item_code ?? '-'} - ${r.item_name ?? '-'}`)}
        {field('GRN Number', r.grn_number ?? '-')}
        {field('Heat Number', r.heat_no ?? '-')}
        {field('Return Qty/UOM', `${qty(r.quantity)} ${r.uom ?? ''}`.trim())}
        {field('Return Date', fmtIssueDate(r.return_date))}
        {field('Status', <StatusBadge status={r.status} raw={r.raw_status} />)}
        {field('Submitted By', r.submitted_by_name ?? '-')}
      </dl>
      {r.status === 'Sent Back for Correction' && (
        <div className="mt-3 text-xs">
          <p className="text-gray-500">Stores&apos; Reason</p>
          <p className="font-medium text-red-700 whitespace-pre-wrap break-words">{r.send_back_reason ?? 'No reason saved.'}</p>
        </div>
      )}

      <div className="mt-4">
        <label htmlFor="cancel-return-reason" className="block text-xs font-medium text-gray-700 mb-1">Cancellation Reason</label>
        <textarea
          id="cancel-return-reason"
          rows={3}
          value={reason}
          maxLength={CANCEL_REASON_MAX}
          disabled={saving || !cancellable}
          onChange={e => { setReason(e.target.value); setReasonError(null); setSubmitError(null) }}
          aria-invalid={!!reasonError}
          className={`w-full px-3 py-2 text-sm border rounded bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-400 ${
            reasonError ? 'border-red-400' : 'border-gray-300'
          }`}
        />
        {reasonError && <p role="alert" className="text-[11px] text-red-700 mt-1">{reasonError}</p>}
      </div>

      {submitError && (
        <p role="alert" className="mt-4 text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">{submitError}</p>
      )}

      <div className="flex justify-end gap-2 mt-5">
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className="px-4 py-2 text-sm border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-60"
        >
          Keep Return
        </button>
        <button
          type="button"
          onClick={submit}
          disabled={!canConfirm}
          className="px-4 py-2 text-sm font-semibold text-white bg-red-600 rounded hover:bg-red-700 disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {saving ? 'Cancelling...' : 'Cancel Return'}
        </button>
      </div>
    </>,
  )
}

export function WorkOrderOperationsMaterials({ workOrderId }: { workOrderId: string | null }) {
  const { data, error, isLoading, mutate } = useSWR<MaterialsResponse>(
    workOrderId ? `/api/work-orders/${workOrderId}/operations-materials` : null,
    fetcher,
    // Re-read the saved records when the user comes back, so a Stores action taken elsewhere shows up here.
    { revalidateOnFocus: true },
  )
  const [viewReturn, setViewReturn] = useState<{ woId: string; returnId: string } | null>(null)
  const [returnLine, setReturnLine] = useState<{ woId: string; line: IssueLine } | null>(null)
  const [correctReturn, setCorrectReturn] = useState<{ woId: string; returnId: string } | null>(null)
  const [cancelReturn, setCancelReturn] = useState<{ woId: string; returnId: string } | null>(null)
  const [notice, setNotice] = useState<{ woId: string; text: string } | null>(null)

  if (!workOrderId) {
    return <div className="p-8 text-center text-sm text-gray-400">Select a work order to view materials.</div>
  }
  if (isLoading || (!data && !error)) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
        <span className="ml-2 text-sm text-gray-500">Loading materials...</span>
      </div>
    )
  }
  if (error || !data) {
    return (
      <div className="p-4">
        <SectionError message={(error as Error | undefined)?.message ?? 'The materials could not be loaded.'} />
      </div>
    )
  }

  // Never render another Work Order's rows if a stale response is ever in hand.
  const current = data.wo_id === workOrderId ? data : null
  if (!current) return null

  const issue = current.issue
  const returnForThisWo = returnLine && returnLine.woId === workOrderId ? returnLine.line : null
  const noticeForThisWo = notice && notice.woId === workOrderId ? notice.text : null
  const todayIst = current.today_ist ?? new Date().toISOString().slice(0, 10)

  const handleSaved = (alreadySubmitted: boolean, saved: SavedReturn | null) => {
    setReturnLine(null)
    setNotice({
      woId: workOrderId,
      text: alreadySubmitted
        ? 'This return was already submitted. The saved result is shown; nothing was recorded again.'
        : `Return submitted${saved && Number.isFinite(saved.quantity) ? ` (${qty(saved.quantity)})` : ''}. It is now Awaiting Stores. Stock and reservations are unchanged until Stores confirms receipt.`,
    })
    void mutate()
  }

  const handleCancelled = (alreadyCancelled: boolean) => {
    setCancelReturn(null)
    setNotice({
      woId: workOrderId,
      text: alreadyCancelled
        ? 'This return was already cancelled. The saved result is shown; nothing was recorded again.'
        : 'Return cancelled. Stock and reservations are unchanged, and the quantity of this return can be returned again.',
    })
    void mutate()
  }

  const handleResubmitted = (alreadyResubmitted: boolean, saved: SavedReturn | null) => {
    setCorrectReturn(null)
    setNotice({
      woId: workOrderId,
      text: alreadyResubmitted
        ? 'This return was already resubmitted. The saved result is shown; nothing was recorded again.'
        : `Return resubmitted${saved && Number.isFinite(saved.quantity) ? ` (${qty(saved.quantity)})` : ''}. It is now Awaiting Stores. Stock and reservations are unchanged until Stores confirms receipt.`,
    })
    void mutate()
  }

  return (
    <div className="p-4 space-y-6">
      {noticeForThisWo && (
        <p role="status" className="flex items-center gap-1.5 text-xs text-green-800 bg-green-50 border border-green-200 rounded px-3 py-2">
          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
          {noticeForThisWo}
        </p>
      )}

      {/* Planned materials */}
      <section aria-labelledby="wo-planned-materials">
        <h3 id="wo-planned-materials" className="text-sm font-bold text-blue-700 uppercase tracking-wide mb-3">Planned Materials</h3>
        {current.plan_error ? (
          <SectionError message={current.plan_error} />
        ) : !current.plan || current.plan.length === 0 ? (
          <div className="text-center py-8 text-sm text-gray-400 border border-dashed border-gray-200 rounded">
            No material plan is saved for this work order.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-gray-50 border-y border-gray-200">
                  <th className={TH}>Material</th>
                  <th className={TH}>Planned Qty</th>
                  <th className={TH}>UOM</th>
                </tr>
              </thead>
              <tbody>
                {current.plan.map((m, idx) => (
                  <tr key={`${m.inventory_item_id ?? 'row'}-${idx}`} className={idx % 2 === 0 ? 'bg-white' : 'bg-gray-50/50'}>
                    <td className="px-3 py-2"><MaterialCell code={m.item_code} name={m.item_name} /></td>
                    <td className="px-3 py-2 font-semibold text-gray-800">{qty(m.planned_qty)}</td>
                    <td className="px-3 py-2 text-gray-600">{m.uom ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Materials issued by Stores */}
      <section aria-labelledby="wo-issued-materials">
        <h3 id="wo-issued-materials" className="text-sm font-bold text-blue-700 uppercase tracking-wide mb-3">Materials Issued by Stores</h3>
        {current.issue_error ? (
          <SectionError message={current.issue_error} />
        ) : !issue || issue.lines.length === 0 ? (
          <div className="text-center py-8 text-sm text-gray-400 border border-dashed border-gray-200 rounded">
            No material has been issued by Stores for this work order yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-gray-50 border-y border-gray-200">
                  <th className={TH}>Material</th>
                  <th className={TH}>Issued Qty/UOM</th>
                  <th className={TH}>GRN Number</th>
                  <th className={TH}>Heat Number</th>
                  <th className={TH}>Issue Date</th>
                  <th className={TH}>Issued By</th>
                  <th className={TH}>Action</th>
                </tr>
              </thead>
              <tbody>
                {issue.lines.map((l, idx) => {
                  const eligible = l.returnable_qty !== null && l.returnable_qty > 0 && !l.return_blocked_reason
                  return (
                    <React.Fragment key={l.issue_line_id}>
                    <tr className={idx % 2 === 0 ? 'bg-white' : 'bg-gray-50/50'}>
                      <td className="px-3 py-2"><MaterialCell code={l.item_code} name={l.item_name} /></td>
                      <td className="px-3 py-2 font-semibold text-gray-800 whitespace-nowrap">
                        {qty(l.issued_qty)} <span className="font-normal text-gray-500">{l.uom ?? ''}</span>
                      </td>
                      <td className="px-3 py-2 font-mono text-gray-700">{l.grn_number ?? '-'}</td>
                      <td className="px-3 py-2 text-gray-700">{l.heat_no ?? '-'}</td>
                      <td className="px-3 py-2 text-gray-600 whitespace-nowrap">{fmtIssueDate(issue.issue_date)}</td>
                      <td className="px-3 py-2 text-gray-600">{issue.issued_by_name ?? '-'}</td>
                      <td className="px-3 py-2">
                        {eligible ? (
                          <button
                            onClick={() => { setNotice(null); setReturnLine({ woId: workOrderId, line: l }) }}
                            className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-blue-400 text-blue-600 rounded hover:bg-blue-50 whitespace-nowrap"
                          >
                            <Undo2 className="w-3 h-3" /> Return Unused Material
                          </button>
                        ) : (
                          <span className="text-[11px] text-gray-400" title={l.return_blocked_reason ?? undefined}>
                            {l.return_blocked_reason ? 'Unavailable' : 'Nothing left to return'}
                          </span>
                        )}
                      </td>
                    </tr>
                    {issue.returns_error ? (
                      l.material_issue_id && (
                        <tr className="bg-red-50/40">
                          <td colSpan={7} className="pl-8 pr-3 py-2"><SectionError message={`Saved returns are unavailable. ${issue.returns_error}`} /></td>
                        </tr>
                      )
                    ) : (
                      l.returns.length > 0 && (
                        <tr className="bg-blue-50/30">
                          <td colSpan={7} className="pl-8 pr-3 pb-2">
                            <ReturnsUnderLine
                              returns={l.returns}
                              uom={l.uom}
                              onView={returnId => setViewReturn({ woId: workOrderId, returnId })}
                              onCorrect={returnId => { setNotice(null); setCorrectReturn({ woId: workOrderId, returnId }) }}
                              onCancel={returnId => { setNotice(null); setCancelReturn({ woId: workOrderId, returnId }) }}
                            />
                          </td>
                        </tr>
                      )
                    )}
                    </React.Fragment>
                  )
                })}
              </tbody>
            </table>
            {!issue.returns_error && issue.lines.every(l => l.returns.length === 0) && (
              <p className="mt-2 text-[11px] text-gray-500">No returns have been submitted for the material issued on this work order.</p>
            )}
          </div>
        )}
      </section>

      {viewReturn && viewReturn.woId === workOrderId && (
        <ReturnDetailsDialog
          key={viewReturn.returnId}
          workOrderId={workOrderId}
          returnId={viewReturn.returnId}
          onClose={() => setViewReturn(null)}
        />
      )}

      {correctReturn && correctReturn.woId === workOrderId && (
        <CorrectReturnDialog
          key={correctReturn.returnId}
          workOrderId={workOrderId}
          returnId={correctReturn.returnId}
          onClose={() => setCorrectReturn(null)}
          onSaved={handleResubmitted}
          onRefresh={() => { void mutate() }}
        />
      )}

      {cancelReturn && cancelReturn.woId === workOrderId && (
        <CancelReturnDialog
          key={cancelReturn.returnId}
          workOrderId={workOrderId}
          returnId={cancelReturn.returnId}
          onClose={() => setCancelReturn(null)}
          onSaved={handleCancelled}
          onRefresh={() => { void mutate() }}
        />
      )}

      {returnForThisWo && (
        <ReturnUnusedMaterialDialog
          key={returnForThisWo.issue_line_id}
          workOrderId={workOrderId}
          woNumber={current.wo_number}
          line={returnForThisWo}
          issueDate={issue?.issue_date ?? null}
          today={todayIst}
          onClose={() => setReturnLine(null)}
          onSaved={handleSaved}
          onRefresh={() => { void mutate() }}
        />
      )}
    </div>
  )
}
