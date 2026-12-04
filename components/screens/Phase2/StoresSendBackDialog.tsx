'use client'

import React, { useEffect, useRef, useState } from 'react'
import useSWR from 'swr'
import { AlertTriangle, X } from 'lucide-react'

type SavedReturn = {
  id: string
  wo_number: string | null
  item_code: string | null
  item_name: string | null
  quantity: number
  uom: string | null
  return_date: string
  submitted_at?: string
  status: string | null
  original_issue_qty: number | null
  issue_confirmed_at: string | null
  issue_confirmed_by_name: string | null
  grn_number: string | null
  heat_no: string | null
  source_available: boolean
  submission_version: number | null
}

const MAX_REASON = 1000
const BLOCKING_CODES = new Set(['STALE', 'STATUS', 'NOT_FOUND', 'CONNECTION'])

const fetchSaved = async ([url]: [string, number]) => {
  const res = await fetch(url, { cache: 'no-store' })
  const body = await res.json().catch(() => null)
  if (!res.ok) throw new Error(body?.error || `Request failed (${res.status}).`)
  return body as { return: SavedReturn }
}

const formatDate = (value: string | null) => {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime())
    ? value
    : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })
}

// Send Back for Correction popup. The return is re-read from the saved records when the popup opens and that snapshot is what the
// server compares against, so nothing here can be edited: no source selector, no second quantity, no date. Cancel only closes the
// popup and discards the unsaved reason; it never cancels the return.
export default function StoresSendBackDialog({
  returnId,
  onClose,
  onSentBack,
  onReload,
}: {
  returnId: string
  onClose: () => void
  onSentBack: (alreadySentBack: boolean) => void
  onReload: () => void | Promise<void>
}) {
  // One key per opened popup: a double click or a retry after a lost response is the same send-back, never a second one.
  const requestKey = useRef<string>(crypto.randomUUID())
  const openedAt = useRef<number>(Date.now())
  const inFlight = useRef(false)
  const dialogRef = useRef<HTMLDivElement>(null)

  const { data, error, isLoading } = useSWR(
    [`/api/stores/receiving/production-returns/${returnId}`, openedAt.current] as [string, number],
    fetchSaved,
    { revalidateOnFocus: false, revalidateOnReconnect: false, revalidateIfStale: false, dedupingInterval: 0, shouldRetryOnError: false },
  )
  const saved = data?.return ?? null

  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [blocked, setBlocked] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    dialogRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !inFlight.current) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const notAwaiting = saved !== null && saved.status !== 'Awaiting Stores'
  const unavailable = saved !== null && !saved.source_available
  const versionMissing = saved !== null && saved.submission_version === null
  const canSubmit = saved !== null && !notAwaiting && !unavailable && !versionMissing && !blocked

  const submit = async () => {
    if (inFlight.current || !saved || !canSubmit) return
    const trimmed = reason.trim()
    if (!trimmed) {
      setReasonError('Enter the reason Production must correct. A reason with only spaces is not accepted.')
      return
    }
    if (trimmed.length > MAX_REASON) {
      setReasonError(`The reason must be ${MAX_REASON} characters or fewer.`)
      return
    }
    setReasonError(null)
    setSubmitError(null)
    inFlight.current = true
    setSaving(true)
    try {
      const res = await fetch(`/api/stores/receiving/production-returns/${saved.id}/send-back`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason: trimmed,
          request_key: requestKey.current,
          expected_version: saved.submission_version,
          expected_quantity: saved.quantity,
          expected_return_date: saved.submitted_at ?? saved.return_date,
        }),
      })
      const body = await res.json().catch(() => null)
      if (res.ok) {
        onSentBack(body?.already_sent_back === true)
        return
      }
      if (body?.code === 'REASON') {
        setReasonError(body.error)
      } else {
        setSubmitError(body?.error || `Send Back for Correction failed (${res.status}).`)
        if (BLOCKING_CODES.has(body?.code)) {
          setBlocked(true)
          await onReload()
        }
      }
    } catch {
      // Uncertain result: reload the saved return and History. The same request key is kept, so pressing the button again cannot
      // create a second send-back.
      setSubmitError(
        'The result could not be confirmed. The saved return has been reloaded - check its status and History before trying again.',
      )
      await onReload()
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  const rows: [string, string][] = saved
    ? [
        ['WO Number', saved.wo_number ?? '—'],
        ['Material', `${saved.item_name ?? '—'}${saved.item_code ? ` (${saved.item_code})` : ''}`],
        [
          'Original Issue',
          `${formatDate(saved.issue_confirmed_at)}${saved.issue_confirmed_by_name ? ` · ${saved.issue_confirmed_by_name}` : ''}${
            saved.original_issue_qty === null ? '' : ` · ${saved.original_issue_qty} ${saved.uom ?? ''}`.trimEnd()
          }`,
        ],
        ['GRN Number', saved.grn_number ?? '—'],
        ['Heat Number', saved.heat_no ?? '—'],
        ['Return Qty / UOM', `${saved.quantity} ${saved.uom ?? ''}`.trim()],
        ['Return Date', formatDate(saved.return_date)],
      ]
    : []

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="send-back-title"
        tabIndex={-1}
        className="w-full max-w-lg bg-white rounded-xl shadow-xl border border-gray-200 focus:outline-none"
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-4">
          <h3 id="send-back-title" className="text-sm font-bold text-gray-900">Send Back for Correction</h3>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close without sending back"
            className="p-1 rounded text-gray-500 hover:bg-gray-100 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="px-5 py-3 space-y-3">
          {error ? (
            <p role="alert" className="flex items-start gap-2 text-xs text-red-700 bg-red-50 rounded px-3 py-2">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>The saved return could not be read, so it cannot be sent back. {error.message}</span>
            </p>
          ) : isLoading || !saved ? (
            <p className="text-xs text-gray-500">Loading the saved return...</p>
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-x-5 gap-y-2.5 text-xs">
                {rows.map(([label, value]) => (
                  <div key={label} className={label === 'Material' || label === 'Original Issue' ? 'col-span-2' : ''}>
                    <dt className="text-gray-500 font-medium">{label}</dt>
                    <dd className="text-gray-900 font-medium mt-0.5">{value}</dd>
                  </div>
                ))}
              </dl>

              {notAwaiting && (
                <p role="alert" className="text-xs text-amber-800 bg-amber-50 rounded px-3 py-2">
                  This return is now {saved.status ?? 'in an unknown status'}, not Awaiting Stores, so it cannot be sent back.
                </p>
              )}
              {unavailable && (
                <p role="alert" className="text-xs text-red-700 bg-red-50 rounded px-3 py-2">
                  The original issue, GRN or Heat Number for this return could not be read, so it cannot be sent back.
                </p>
              )}
              {versionMissing && (
                <p role="alert" className="text-xs text-red-700 bg-red-50 rounded px-3 py-2">
                  Send Back for Correction needs database script 171 to be run first (scripts/171_stores_send_back_production_return.sql).
                </p>
              )}

              <div>
                <label htmlFor="send-back-reason" className="block text-xs font-semibold text-gray-800">
                  Reason <span className="text-red-600" aria-hidden="true">*</span>
                  <span className="sr-only">(required)</span>
                </label>
                <textarea
                  id="send-back-reason"
                  value={reason}
                  onChange={e => { setReason(e.target.value); if (reasonError) setReasonError(null) }}
                  disabled={!canSubmit || saving}
                  rows={4}
                  maxLength={MAX_REASON}
                  aria-invalid={reasonError ? true : undefined}
                  aria-describedby={reasonError ? 'send-back-reason-error' : 'send-back-reason-help'}
                  placeholder="Explain what Production must correct in this return."
                  className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-xs text-gray-900 placeholder:text-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:bg-gray-50"
                />
                {reasonError ? (
                  <p id="send-back-reason-error" role="alert" className="mt-1 text-xs text-red-700">{reasonError}</p>
                ) : (
                  <p id="send-back-reason-help" className="mt-1 text-[11px] text-gray-500 leading-relaxed">
                    Production sees this reason. Sending back does not move material or change stock; the quantity stays reserved.
                  </p>
                )}
              </div>
            </>
          )}

          {submitError && (
            <p role="alert" className="text-xs text-red-700 bg-red-50 rounded px-3 py-2">{submitError}</p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 pb-4">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-3 py-1.5 rounded border border-gray-300 text-gray-700 text-xs font-medium hover:bg-gray-50 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!canSubmit || saving}
            className="px-3 py-1.5 rounded bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
          >
            {saving ? 'Sending back...' : 'Send Back for Correction'}
          </button>
        </div>
      </div>
    </div>
  )
}
