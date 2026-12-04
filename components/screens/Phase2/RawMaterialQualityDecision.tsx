'use client'

import React, { useEffect, useState } from 'react'
import { AlertCircle, CheckCircle2, X } from 'lucide-react'
import { formatQuantity } from '@/lib/inventory/stock-rules'
import {
  DECISION_REASON_MAX,
  rmtDecimals,
  type HistoryEvent,
  type RodEntry,
} from '@/lib/qc/raw-material-testing'
import RawMaterialCorrectEntry from '@/components/screens/Phase2/RawMaterialCorrectEntry'

function formatDateTime(d: string | null) {
  if (!d) return '—'
  const dt = new Date(d)
  return Number.isNaN(dt.getTime())
    ? d
    : dt.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function Notice({ tone, children }: { tone: 'amber' | 'red' | 'green'; children: React.ReactNode }) {
  const styles = {
    amber: 'bg-amber-50 border-amber-200 text-amber-800',
    red: 'bg-red-50 border-red-200 text-red-700',
    green: 'bg-green-50 border-green-200 text-green-700',
  }[tone]
  return (
    <div role={tone === 'red' ? 'alert' : 'status'} className={`flex items-start gap-2 border rounded px-3 py-2 text-xs ${styles}`}>
      {tone === 'green' ? <CheckCircle2 size={14} className="mt-0.5 flex-shrink-0" /> : <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />}
      <span>{children}</span>
    </div>
  )
}

type Popup = { kind: 'reject' | 'correct'; rod: RodEntry } | null

export default function RawMaterialQualityDecision({
  lineId,
  uom,
  rods,
  history,
  historyError,
  canEdit,
  onChanged,
}: {
  lineId: string
  uom: string | null
  rods: RodEntry[]
  history: HistoryEvent[]
  historyError?: string | null
  canEdit: boolean
  onChanged: () => void
}) {
  const decimals = rmtDecimals(uom)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [popup, setPopup] = useState<Popup>(null)
  const [correcting, setCorrecting] = useState<RodEntry | null>(null)
  const [message, setMessage] = useState<{ tone: 'red' | 'green'; text: string } | null>(null)

  async function send(action: 'approve' | 'reject' | 'correct', rod: RodEntry, reason?: string): Promise<string | null> {
    setBusyId(rod.id)
    setMessage(null)
    try {
      const res = await fetch(`/api/qc/raw-material-testing/${lineId}/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, entry_id: rod.id, reason: reason ?? null }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        const text = json.error ?? 'Unable to record the decision.'
        setMessage({ tone: 'red', text })
        return text
      }
      const heat = rod.heat_no ?? 'heat'
      setMessage({
        tone: 'green',
        text:
          action === 'approve'
            ? `Heat ${heat} approved for use. Its quantity is now available to Stores through the existing Receive into Stock step.`
            : action === 'reject'
              ? `Heat ${heat} rejected.`
              : `Decision for Heat ${heat} withdrawn. It needs a fresh Quality review.`,
      })
      onChanged()
      return null
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="bg-white border border-gray-200 rounded-lg">
      <div className="px-4 py-2.5 border-b border-gray-100">
        <h2 className="text-sm font-medium text-gray-900">Quality Decision</h2>
        <p className="text-[11px] text-gray-500 mt-0.5">
          Each Heat is decided on its own. Complete reports do not decide acceptability: Approve for Use and Reject are separate Quality actions.
          Neither one adds stock; Stores still receives approved quantity.
        </p>
      </div>

      <div className="px-4 py-3 space-y-3">
        {!canEdit && <Notice tone="amber">You can view these decisions but do not have permission to record them.</Notice>}
        {message && <Notice tone={message.tone}>{message.text}</Notice>}

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-gray-500 border-b border-gray-100">
                <th className="py-2 pr-2 font-medium">Heat Number</th>
                <th className="px-2 py-2 font-medium w-32">Material Qty</th>
                <th className="px-2 py-2 font-medium">Report Status</th>
                <th className="px-2 py-2 font-medium">Quality Decision</th>
                <th className="px-2 py-2 font-medium w-52">Action</th>
              </tr>
            </thead>
            <tbody>
              {rods.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-3 text-gray-500">No heats have been identified yet.</td>
                </tr>
              )}
              {rods.map(r => {
                const p = r.progress
                const busy = busyId === r.id
                const approveTitle = !p
                  ? 'Progress is not available'
                  : p.can_approve
                    ? 'Approve this heat for use'
                    : !p.identified
                      ? 'Save both Heat Number and Material Qty first'
                      : p.sample_sending === 'Not Sent'
                        ? 'Record Sample Sending first'
                        : p.missing.join('; ') || 'Report evidence is not complete'
                return (
                  <tr key={r.id} className="border-b border-gray-50 last:border-b-0 align-top">
                    <td className="py-2 pr-2 text-gray-800">{r.heat_no ?? <span className="text-amber-700">Missing</span>}</td>
                    <td className="px-2 py-2 text-gray-800">
                      {r.material_qty === null ? <span className="text-amber-700">Missing</span> : `${formatQuantity(r.material_qty, decimals)} ${uom ?? ''}`}
                    </td>
                    <td className="px-2 py-2 text-gray-800">{p?.report_label ?? '—'}</td>
                    <td className="px-2 py-2">
                      {!p ? (
                        '—'
                      ) : p.decision === 'Pending' ? (
                        <span className="text-gray-700">Pending</span>
                      ) : (
                        <div>
                          <p className={p.decision === 'Rejected' ? 'text-red-700 font-medium' : 'text-green-700 font-medium'}>{p.decision}</p>
                          <p className="text-[11px] text-gray-500">
                            {p.decided_by_name ?? 'Unknown user'} · {formatDateTime(p.decided_at)}
                          </p>
                          {p.rejection_reason && <p className="text-[11px] text-gray-600 mt-0.5 break-words">Reason: {p.rejection_reason}</p>}
                        </div>
                      )}
                    </td>
                    <td className="px-2 py-2">
                      {!p ? null : p.decision === 'Pending' ? (
                        canEdit ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={!p.can_approve || busy}
                              title={approveTitle}
                              onClick={() => send('approve', r)}
                              className="px-2.5 py-1 rounded bg-green-600 text-white text-xs font-medium hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              {busy ? 'Saving…' : 'Approve for Use'}
                            </button>
                            <button
                              type="button"
                              disabled={!p.can_reject || busy}
                              onClick={() => {
                                setMessage(null)
                                setPopup({ kind: 'reject', rod: r })
                              }}
                              className="px-2.5 py-1 rounded border border-red-300 text-red-700 text-xs font-medium hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              Reject
                            </button>
                            {p.sample_sending === 'Sent' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setMessage(null)
                                  setCorrecting(r)
                                }}
                                className="px-2.5 py-1 rounded border border-gray-300 text-gray-700 text-xs font-medium hover:bg-gray-50 disabled:opacity-50"
                              >
                                Correct Entry
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )
                      ) : p.received_into_stock ? (
                        <span className="text-gray-500">Received into stock. Not changeable here.</span>
                      ) : canEdit ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setMessage(null)
                            setCorrecting(r)
                          }}
                          className="px-2.5 py-1 rounded border border-gray-300 text-gray-700 text-xs font-medium hover:bg-gray-50 disabled:opacity-50"
                        >
                          Correct Entry
                        </button>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <section aria-label="History" className="border-t border-gray-100 pt-3">
          <h3 className="text-xs font-medium text-gray-700 mb-2">History</h3>
          {historyError ? (
            <Notice tone="red">History could not be loaded: {historyError}</Notice>
          ) : history.length === 0 ? (
            <p className="text-[11px] text-gray-500">No activity has been recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead>
                  <tr className="text-left text-gray-500 border-b border-gray-100">
                    <th className="py-1.5 pr-2 font-medium whitespace-nowrap">Recorded At</th>
                    <th className="px-2 py-1.5 font-medium whitespace-nowrap">Recorded By</th>
                    <th className="px-2 py-1.5 font-medium">Heat Number(s)</th>
                    <th className="px-2 py-1.5 font-medium">Action</th>
                    <th className="px-2 py-1.5 font-medium">Details / Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map(h => (
                    <tr key={h.id} className="border-b border-gray-50 last:border-b-0 align-top">
                      <td className="py-1.5 pr-2 text-gray-600 whitespace-nowrap">{formatDateTime(h.recorded_at)}</td>
                      <td className="px-2 py-1.5 text-gray-700">{h.recorded_by ?? 'Unknown user'}</td>
                      <td className="px-2 py-1.5 text-gray-700">{h.heat_numbers.length ? h.heat_numbers.join(', ') : '—'}</td>
                      <td className="px-2 py-1.5 text-gray-800 font-medium">{h.action}</td>
                      <td className="px-2 py-1.5 text-gray-600 whitespace-pre-line break-words">{h.details || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {correcting && (
        <RawMaterialCorrectEntry
          lineId={lineId}
          entryId={correcting.id}
          onClose={() => setCorrecting(null)}
          onSaved={text => {
            setCorrecting(null)
            setMessage({ tone: 'green', text })
            onChanged()
          }}
        />
      )}

      {popup && (
        <ReasonPopup
          kind={popup.kind}
          rod={popup.rod}
          onClose={() => setPopup(null)}
          onConfirm={async reason => {
            const err = await send(popup.kind === 'reject' ? 'reject' : 'correct', popup.rod, reason)
            if (!err) setPopup(null)
            return err
          }}
        />
      )}
    </div>
  )
}

function ReasonPopup({
  kind,
  rod,
  onClose,
  onConfirm,
}: {
  kind: 'reject' | 'correct'
  rod: RodEntry
  onClose: () => void
  onConfirm: (reason: string) => Promise<string | null>
}) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isReject = kind === 'reject'

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  async function submit() {
    if (!reason.trim()) {
      setError(isReject ? 'Enter the Rejection Reason.' : 'Enter the reason for the correction.')
      return
    }
    setBusy(true)
    setError(null)
    const err = await onConfirm(reason.trim())
    if (err) {
      setError(err)
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby="rmt-decision-title" className="bg-white rounded-lg shadow-lg w-full max-w-md">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
          <h2 id="rmt-decision-title" className="text-sm font-medium text-gray-900">
            {isReject ? `Reject Heat ${rod.heat_no ?? ''}` : `Correct Entry — Heat ${rod.heat_no ?? ''}`}
          </h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="text-gray-400 hover:text-gray-700 disabled:opacity-50">
            <X size={16} />
          </button>
        </div>
        <div className="px-4 py-3 space-y-3 text-xs">
          {isReject ? (
            <p className="text-gray-600">
              Rejecting records Quality&apos;s decision for this heat only. It does not return the material to the supplier, dispose of it or change stock.
            </p>
          ) : (
            <p className="text-gray-600">
              This withdraws the current decision ({rod.progress?.decision}) for this heat only. The earlier decision stays in History and the heat needs a fresh
              Quality review. This is possible only until Stores receives it into stock.
            </p>
          )}
          <div>
            <label htmlFor="rmt-decision-reason" className="block text-[11px] text-gray-500 mb-1">
              {isReject ? 'Rejection Reason (required)' : 'Reason for correction (required)'}
            </label>
            <textarea
              id="rmt-decision-reason"
              value={reason}
              maxLength={DECISION_REASON_MAX}
              rows={3}
              onChange={e => setReason(e.target.value)}
              className="w-full border border-gray-200 rounded px-2 py-1.5 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400"
            />
          </div>
          {error && <Notice tone="red">{error}</Notice>}
        </div>
        <div className="flex justify-end gap-2 px-4 py-3 border-t border-gray-100">
          <button type="button" onClick={onClose} disabled={busy} className="px-3 py-1.5 rounded border border-gray-300 text-xs text-gray-700 hover:bg-gray-50 disabled:opacity-50">
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={busy}
            className={`px-3 py-1.5 rounded text-white text-xs font-medium disabled:opacity-50 ${isReject ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'}`}
          >
            {busy ? 'Saving…' : isReject ? 'Confirm Rejection' : 'Withdraw Decision'}
          </button>
        </div>
      </div>
    </div>
  )
}
