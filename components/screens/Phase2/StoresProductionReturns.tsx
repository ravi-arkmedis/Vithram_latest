'use client'

import React, { useRef, useState } from 'react'
import useSWR from 'swr'
import { AlertTriangle, CheckCircle2, RefreshCw, Undo2 } from 'lucide-react'
import StoresSendBackDialog from './StoresSendBackDialog'

type ReturnStatus = 'Awaiting Stores' | 'Sent Back for Correction' | 'Accepted' | 'Cancelled'

type ProductionReturn = {
  id: string
  issue_id: string
  wo_number: string | null
  item_code: string | null
  item_name: string | null
  quantity: number
  uom: string | null
  return_date: string
  submitted_by_name: string | null
  status: ReturnStatus | null
  raw_status: string
  accepted_by_name: string | null
  accepted_at: string | null
  issue_confirmed_at: string | null
  issue_confirmed_by_name: string | null
  original_issue_qty: number | null
  grn_number: string | null
  heat_no: string | null
  source_available: boolean
  submission_version: number | null
  send_back_reason: string | null
  sent_back_by_name: string | null
  sent_back_at: string | null
}

type ReturnEvent = {
  id: string
  event_no: number
  event_type: string
  previous_status: string
  new_status: string
  reason: string
  return_qty: number
  acted_by_name: string | null
  acted_at: string
}

const fetcher = async (url: string) => {
  const res = await fetch(url, { cache: 'no-store' })
  const body = await res.json().catch(() => null)
  if (!res.ok) throw new Error(body?.error || `Request failed (${res.status}).`)
  return body
}

const formatDate = (value: string | null) => {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime())
    ? value
    : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })
}

const formatDateTime = (value: string | null) => {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime())
    ? value
    : d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })
}

const STATUS_STYLE: Record<ReturnStatus, string> = {
  'Awaiting Stores': 'bg-amber-50 text-amber-800 border-amber-200',
  'Sent Back for Correction': 'bg-orange-50 text-orange-800 border-orange-200',
  Accepted: 'bg-green-50 text-green-800 border-green-200',
  Cancelled: 'bg-gray-100 text-gray-600 border-gray-200',
}

const th = 'text-left px-3 py-2 font-semibold text-gray-600 border-b border-gray-200 whitespace-nowrap'

// Read-only. Opening, selecting, switching or reloading never posts a return, GRN, receipt, reservation or Stock History event.
export default function StoresProductionReturns() {
  const { data, error, isLoading, isValidating, mutate } = useSWR<{ returns: ProductionReturn[] }>(
    '/api/stores/receiving/production-returns',
    fetcher,
    { revalidateOnFocus: false },
  )
  const [selectedId, setSelectedId] = useState<string | null>(null)

  // Details are re-read from the saved records for the selected return, so switching never shows the previous entry.
  const { data: detail, error: detailError, isLoading: detailLoading, mutate: mutateDetail } = useSWR<{ return: ProductionReturn; events: ReturnEvent[] | null; history_unavailable: string | null }>(
    selectedId ? `/api/stores/receiving/production-returns/${selectedId}` : null,
    fetcher,
    { revalidateOnFocus: false },
  )
  const shown = detail?.return && detail.return.id === selectedId ? detail.return : null
  const returns = data?.returns ?? []

  // Confirm Receipt. The server takes only the return id; quantity, date and source are the saved values.
  const [confirming, setConfirming] = useState(false)
  const [confirmAsked, setConfirmAsked] = useState(false)
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const [confirmNotice, setConfirmNotice] = useState<string | null>(null)
  const inFlight = useRef(false)

  // Send Back for Correction. The popup re-reads the saved return itself; this only remembers which return it was opened for.
  const [sendBackId, setSendBackId] = useState<string | null>(null)

  const selectReturn = (id: string | null) => {
    setSelectedId(id)
    setConfirmAsked(false)
    setConfirmError(null)
    setConfirmNotice(null)
  }

  const reloadReturns = async () => {
    await Promise.all([mutate(), mutateDetail()])
  }

  const openSendBack = (id: string) => {
    setConfirmAsked(false)
    setConfirmError(null)
    setConfirmNotice(null)
    setSendBackId(id)
  }

  const handleSentBack = async (id: string, alreadySentBack: boolean) => {
    setSendBackId(null)
    setSelectedId(id)
    setConfirmError(null)
    setConfirmNotice(
      alreadySentBack
        ? 'This return was already sent back. The saved result is shown; nothing was recorded again.'
        : 'Sent back for correction. Stock and reservations are unchanged; Production can now see the reason.',
    )
    await reloadReturns()
  }

  const closeSendBack = () => {
    setSendBackId(null)
    void reloadReturns()
  }

  const confirmReceipt = async (returnId: string) => {
    if (inFlight.current) return
    inFlight.current = true
    setConfirming(true)
    setConfirmError(null)
    setConfirmNotice(null)
    try {
      const res = await fetch(`/api/stores/receiving/production-returns/${returnId}/confirm`, { method: 'POST' })
      const body = await res.json().catch(() => null)
      if (!res.ok) {
        setConfirmError(body?.error || `Confirm Receipt failed (${res.status}).`)
      } else {
        setConfirmNotice(
          body?.already_accepted
            ? 'This return was already accepted. The saved result is shown; nothing was posted again.'
            : 'Receipt confirmed. The reservation was released and the stock History updated.',
        )
      }
    } catch {
      // The result is uncertain: reload the saved return below instead of reporting a failure or retrying blindly.
      setConfirmError('The result could not be confirmed. The saved return has been reloaded - check its status before trying again.')
    } finally {
      setConfirmAsked(false)
      await Promise.all([mutate(), mutateDetail()])
      inFlight.current = false
      setConfirming(false)
    }
  }

  return (
    <section aria-labelledby="production-returns-title" className="space-y-3 pt-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="production-returns-title" className="text-sm font-bold text-gray-900 flex items-center gap-2">
            <Undo2 className="w-4 h-4 text-blue-600" aria-hidden="true" /> Returns from Production
          </h2>
          <p className="text-xs text-gray-600 mt-1 leading-relaxed max-w-2xl">
            Unused raw material that Production has returned against an original material issue. Each saved return is one row. Viewing this
            list changes no stock, reservation or history.
          </p>
        </div>
        <button
          type="button"
          onClick={() => { void mutate() }}
          disabled={isValidating}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isValidating ? 'animate-spin' : ''}`} aria-hidden="true" /> Refresh
        </button>
      </div>

      {error ? (
        <div role="alert" className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Returns from Production are unavailable. {error.message}</span>
        </div>
      ) : isLoading || !data ? (
        <p className="text-xs text-gray-500">Loading returns from Production...</p>
      ) : (
        <div className="bg-white border border-gray-200 rounded-xl overflow-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-gray-100">
              <tr>
                {['WO Number', 'Material', 'Return Qty / UOM', 'Return Date', 'Submitted By', 'Status', 'Action'].map(h => (
                  <th key={h} scope="col" className={th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {returns.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-gray-500">No returns have been submitted by Production.</td>
                </tr>
              ) : (
                returns.map(r => {
                  const isSel = r.id === selectedId
                  return (
                    <tr key={r.id} className={`border-b border-gray-100 last:border-b-0 ${isSel ? 'bg-blue-50' : ''}`}>
                      <td className="px-3 py-2 font-mono text-gray-900">{r.wo_number ?? '—'}</td>
                      <td className="px-3 py-2">
                        <span className="font-medium text-gray-900">{r.item_name ?? '—'}</span>
                        <span className="block font-mono text-gray-500">{r.item_code ?? '—'}</span>
                      </td>
                      <td className="px-3 py-2 text-gray-900 whitespace-nowrap">{r.quantity} {r.uom ?? ''}</td>
                      <td className="px-3 py-2 text-gray-700 whitespace-nowrap">{formatDate(r.return_date)}</td>
                      <td className="px-3 py-2 text-gray-700">{r.submitted_by_name ?? '—'}</td>
                      <td className="px-3 py-2">
                        {r.status ? (
                          <span className={`inline-block px-2 py-0.5 rounded-full border text-[11px] font-semibold ${STATUS_STYLE[r.status]}`}>{r.status}</span>
                        ) : (
                          <span className="text-gray-500">Status unavailable ({r.raw_status || 'blank'})</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => selectReturn(isSel ? null : r.id)}
                            aria-expanded={isSel}
                            className="px-2.5 py-1 rounded border border-gray-300 text-gray-700 font-medium hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                          >
                            {isSel ? 'Hide Details' : 'View Details'}
                          </button>
                          {r.status === 'Awaiting Stores' && r.source_available ? (
                            <>
                              <button
                                type="button"
                                onClick={() => selectReturn(r.id)}
                                title="Open the saved entry to check it, then confirm receipt."
                                className="px-2.5 py-1 rounded border border-blue-300 text-blue-700 font-medium hover:bg-blue-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                              >
                                Confirm Receipt
                              </button>
                              <button
                                type="button"
                                onClick={() => openSendBack(r.id)}
                                title="Ask Production to correct this return. No stock moves."
                                className="px-2.5 py-1 rounded border border-orange-300 text-orange-700 font-medium hover:bg-orange-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                              >
                                Send Back for Correction
                              </button>
                            </>
                          ) : (
                            <span className="text-gray-500">View only</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {selectedId && (
        <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-2" aria-live="polite">
          <h3 className="text-xs font-bold text-gray-800">Return source details</h3>
          {detailError ? (
            <p role="alert" className="text-xs text-red-700 bg-red-50 rounded px-3 py-2">Details are unavailable. {detailError.message}</p>
          ) : detailLoading || !shown ? (
            <p className="text-xs text-gray-500">Loading details...</p>
          ) : !shown.source_available ? (
            <p role="alert" className="text-xs text-red-700 bg-red-50 rounded px-3 py-2">
              The original issue, GRN or Heat Number for this return could not be read, so its details are unavailable.
            </p>
          ) : (
            <dl className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-3 text-xs">
              {[
                ['WO Number', shown.wo_number ?? '—'],
                ['Item Code', shown.item_code ?? '—'],
                ['Item Name', shown.item_name ?? '—'],
                ['Return Qty / UOM', `${shown.quantity} ${shown.uom ?? ''}`.trim()],
                ['Return Date', formatDate(shown.return_date)],
                ['Submitted By', shown.submitted_by_name ?? '—'],
                ['Original Issue', `${formatDate(shown.issue_confirmed_at)}${shown.issue_confirmed_by_name ? ` · ${shown.issue_confirmed_by_name}` : ''}`],
                ['Original Issue Qty', shown.original_issue_qty === null ? '—' : `${shown.original_issue_qty} ${shown.uom ?? ''}`.trim()],
                ['GRN Number', shown.grn_number ?? '—'],
                ['Heat Number', shown.heat_no ?? '—'],
                ['Status', shown.status ?? `Unavailable (${shown.raw_status || 'blank'})`],
                ...(shown.status === 'Accepted'
                  ? [
                      ['Accepted By', shown.accepted_by_name ?? '—'],
                      ['Accepted At', formatDateTime(shown.accepted_at)],
                    ]
                  : []),
                ...(shown.status === 'Sent Back for Correction'
                  ? [
                      ['Sent Back By', shown.sent_back_by_name ?? '—'],
                      ['Sent Back At', formatDateTime(shown.sent_back_at)],
                      ['Reason', shown.send_back_reason ?? '—'],
                    ]
                  : []),
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-gray-500 font-medium">{label}</dt>
                  <dd className="text-gray-900 font-medium mt-0.5">{value}</dd>
                </div>
              ))}
            </dl>
          )}

          {shown && (detail?.history_unavailable || (detail?.events && detail.events.length > 0)) && (
            <div className="pt-2 border-t border-gray-100 space-y-1.5">
              <h4 className="text-xs font-bold text-gray-800">History</h4>
              {detail?.history_unavailable ? (
                <p role="alert" className="text-xs text-red-700 bg-red-50 rounded px-3 py-2">{detail.history_unavailable}</p>
              ) : (
                <ol className="space-y-1.5">
                  {detail?.events?.map(ev => (
                    <li key={ev.id} className="text-xs bg-gray-50 border border-gray-100 rounded px-3 py-2">
                      <p className="text-gray-900 font-medium">
                        {ev.event_type === 'Submitted' ? 'Submitted by Production' : ev.event_type}
                        <span className="font-normal text-gray-600">
                          {ev.event_type === 'Submitted'
                            ? ' · Awaiting Stores'
                            : ` · ${ev.previous_status === 'Submitted' ? 'Awaiting Stores' : ev.previous_status} to ${ev.new_status}`}
                        </span>
                      </p>
                      <p className="text-gray-700 mt-0.5 whitespace-pre-wrap break-words">{ev.reason}</p>
                      <p className="text-gray-500 mt-0.5">
                        {ev.acted_by_name ?? '—'} · {formatDateTime(ev.acted_at)} · {ev.return_qty} {shown.uom ?? ''}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}

          {confirmNotice && (
            <p role="status" className="flex items-center gap-1.5 text-xs text-green-800 bg-green-50 rounded px-3 py-2">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              {confirmNotice}
            </p>
          )}
          {confirmError && (
            <p role="alert" className="text-xs text-red-700 bg-red-50 rounded px-3 py-2">{confirmError}</p>
          )}

          {shown && shown.source_available && shown.status === 'Awaiting Stores' && (
            <div className="pt-2 border-t border-gray-100">
              {confirmAsked ? (
                <div className="space-y-2">
                  <p className="text-xs text-gray-800">
                    Confirm that Stores has physically received <span className="font-semibold">{shown.quantity} {shown.uom ?? ''}</span> of{' '}
                    <span className="font-semibold">{shown.item_name ?? shown.item_code}</span> back from Production
                    (GRN {shown.grn_number ?? '—'}, Heat {shown.heat_no ?? '—'}). The quantity and Return Date are the saved values and cannot be changed here.
                    This cannot be undone.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={confirming}
                      onClick={() => confirmReceipt(shown.id)}
                      className="px-3 py-1.5 rounded bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                    >
                      {confirming ? 'Confirming...' : 'Yes, Confirm Receipt'}
                    </button>
                    <button
                      type="button"
                      disabled={confirming}
                      onClick={() => setConfirmAsked(false)}
                      className="px-3 py-1.5 rounded border border-gray-300 text-gray-700 text-xs font-medium hover:bg-gray-50 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={confirming}
                  onClick={() => { setConfirmError(null); setConfirmNotice(null); setConfirmAsked(true) }}
                  className="px-3 py-1.5 rounded bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  Confirm Receipt
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {sendBackId && (
        <StoresSendBackDialog
          key={sendBackId}
          returnId={sendBackId}
          onClose={closeSendBack}
          onSentBack={alreadySentBack => { void handleSentBack(sendBackId, alreadySentBack) }}
          onReload={reloadReturns}
        />
      )}
    </section>
  )
}
