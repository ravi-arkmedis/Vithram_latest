'use client'

import React, { useEffect, useRef, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import SelectSourceDialog, { type IssueLineTarget, type IssueSource } from './SelectSourceDialog'

export type CorrectableIssue = {
  issue_date: string
  issued_by_name: string | null
  recorded_at: string
  correction_version: number
  lines: {
    line_no: number
    inventory_item_id: string | null
    stock_source_id: string
    item_code: string | null
    item_name: string | null
    issued_qty: number
    uom: string | null
    grn_number: string | null
    heat_no: string | null
  }[]
}

interface Props {
  woId: string
  woNumber: string
  issue: CorrectableIssue
  onClose: () => void
  onSaved: () => Promise<void> | void
  // Reloads the saved issue and returns true when a correction newer than the one this editor opened on is already saved.
  checkSaved: (openedVersion: number) => Promise<boolean>
  onReload: () => Promise<void> | void
}

const todayIst = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

const formatDateTime = (value: string | null) => {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime())
    ? value
    : d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })
}

const th = 'text-left px-3 py-2 font-semibold text-gray-600 border-b border-gray-200'

// Only the source of each line and the Issue Date can change here. Quantity, UOM, material and Work Order are shown read-only.
// Cancelling or closing discards every pending edit; nothing is saved until Save Correction succeeds.
export default function StoresCorrectIssueDialog({ woId, woNumber, issue, onClose, onSaved, checkSaved, onReload }: Props) {
  const openedVersion = useRef(issue.correction_version).current
  const [issueDate, setIssueDate] = useState(issue.issue_date)
  const [reason, setReason] = useState('')
  const [picked, setPicked] = useState<Record<string, IssueSource>>({})
  const [pickerLine, setPickerLine] = useState<IssueLineTarget | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ text: string; stale: boolean } | null>(null)
  const submitting = useRef(false)
  const requestId = useRef<string>(crypto.randomUUID())

  useEffect(() => {
    if (pickerLine) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting.current) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, pickerLine])

  const effective = (l: CorrectableIssue['lines'][number]) => {
    const p = l.inventory_item_id ? picked[l.inventory_item_id] : undefined
    return p && p.stock_source_id !== l.stock_source_id ? p : null
  }
  const sourceChanged = issue.lines.some(l => effective(l))
  const dateChanged = issueDate !== issue.issue_date
  const hasChange = sourceChanged || dateChanged
  const reasonOk = reason.trim().length > 0
  const dateOk = !!issueDate && issueDate <= todayIst()
  const canSave = hasChange && reasonOk && dateOk && !busy

  const save = async () => {
    if (submitting.current || !canSave) return
    submitting.current = true
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(`/api/stores/issue-requests/${woId}/correct`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request_id: requestId.current,
          expected_version: openedVersion,
          issue_date: issueDate,
          reason: reason.trim(),
          selections: issue.lines.map(l => ({
            inventory_item_id: l.inventory_item_id,
            stock_source_id: effective(l)?.stock_source_id ?? l.stock_source_id,
          })),
        }),
      })
      const body = await res.json().catch(() => null)
      if (!res.ok) {
        setError({ text: body?.error ?? `The correction could not be saved (${res.status}). Nothing was changed.`, stale: body?.code === 'STALE_EDITOR' })
        return
      }
      await onSaved()
    } catch {
      // Outcome unknown: read the saved issue before anything is retried. The same request id makes a retry safe.
      const saved = await checkSaved(openedVersion).catch(() => false)
      if (saved) {
        await onSaved()
      } else {
        setError({ text: 'The result could not be confirmed. The saved issue was checked and no correction is recorded yet. You can retry safely.', stale: false })
      }
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return (
    <>
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose() }}>
        <div role="dialog" aria-modal="true" aria-labelledby="correct-issue-title" className="w-full max-w-4xl bg-white rounded-lg shadow-xl flex flex-col max-h-[90vh]">
          <div className="px-5 py-3 border-b border-gray-200">
            <h2 id="correct-issue-title" className="text-sm font-bold text-gray-900">Correct Issue — {woNumber}</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Only the source and the Issue Date can be corrected. Material, issued quantity and UOM are locked, and the original recording stays in History.
            </p>
            <p className="text-xs text-gray-500 mt-0.5">
              Originally issued by {issue.issued_by_name ?? '—'} · Recorded {formatDateTime(issue.recorded_at)}
            </p>
          </div>

          <div className="px-5 py-3 overflow-auto space-y-3">
            <div className="border border-gray-200 rounded overflow-auto">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-gray-100">
                  <tr>
                    {['Item Code', 'Item Name', 'Issued Qty', 'UOM', 'GRN Number', 'Heat Number', 'Source'].map(h => (
                      <th key={h} scope="col" className={th}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {issue.lines.map(l => {
                    const choice = effective(l)
                    return (
                      <tr key={l.line_no} className="border-b border-gray-100 last:border-b-0">
                        <td className="px-3 py-2 font-mono text-gray-600">{l.item_code ?? '—'}</td>
                        <td className="px-3 py-2 font-medium text-gray-900">{l.item_name ?? '—'}</td>
                        <td className="px-3 py-2 text-gray-900">{l.issued_qty}</td>
                        <td className="px-3 py-2 text-gray-600">{l.uom ?? '—'}</td>
                        <td className="px-3 py-2 font-mono text-gray-700">{choice ? choice.grn_number ?? '—' : l.grn_number ?? '—'}</td>
                        <td className="px-3 py-2 font-mono text-gray-900">{choice ? choice.heat_no : l.heat_no ?? '—'}</td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            disabled={busy || !l.inventory_item_id}
                            onClick={() =>
                              setPickerLine({
                                inventory_item_id: l.inventory_item_id as string,
                                item_code: l.item_code,
                                item_name: l.item_name,
                                planned_qty: l.issued_qty,
                                uom: l.uom,
                              })
                            }
                            className="px-2.5 py-1 rounded border border-blue-300 text-blue-700 font-medium hover:bg-blue-50 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                          >
                            Select Source
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-start gap-4">
              <label className="text-xs text-gray-700">
                <span className="block font-semibold mb-1">Issue Date</span>
                <input
                  type="date"
                  value={issueDate}
                  max={todayIst()}
                  onChange={e => setIssueDate(e.target.value)}
                  disabled={busy}
                  className="border border-gray-300 rounded px-2 py-1.5 text-xs text-gray-900 bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                />
              </label>
              <label className="text-xs text-gray-700 flex-1 min-w-64">
                <span className="block font-semibold mb-1">Correction Reason <span className="text-red-600">*</span></span>
                <textarea
                  value={reason}
                  onChange={e => setReason(e.target.value)}
                  disabled={busy}
                  rows={2}
                  maxLength={1000}
                  required
                  className="w-full border border-gray-300 rounded px-2 py-1.5 text-xs text-gray-900 bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                />
              </label>
            </div>

            {!hasChange && <p className="text-xs text-gray-500">Change a source or the Issue Date to enable Save Correction.</p>}
            {hasChange && !reasonOk && <p className="text-xs text-amber-700">Enter the Correction Reason to save.</p>}

            {error && (
              <div role="alert" className="flex items-start gap-2 text-xs text-red-700 bg-red-50 rounded px-3 py-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p>{error.text}</p>
                  {error.stale && (
                    <button
                      type="button"
                      onClick={async () => { await onReload(); onClose() }}
                      className="px-2.5 py-1 rounded border border-red-300 text-red-700 font-medium hover:bg-red-100"
                    >
                      Reload saved issue
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="px-5 py-3 border-t border-gray-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="px-3 py-1.5 rounded border border-gray-300 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => { void save() }}
              disabled={!canSave}
              className="px-3 py-1.5 rounded bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              {busy ? 'Saving...' : 'Save Correction'}
            </button>
          </div>
        </div>
      </div>

      {pickerLine && (
        <SelectSourceDialog
          woId={woId}
          line={pickerLine}
          qtyLabel="Issued Qty"
          sourcesUrl={`/api/stores/issue-requests/${woId}/correct/sources?inventory_item_id=${pickerLine.inventory_item_id}`}
          selectedSourceId={
            picked[pickerLine.inventory_item_id]?.stock_source_id ??
            issue.lines.find(l => l.inventory_item_id === pickerLine.inventory_item_id)?.stock_source_id ??
            null
          }
          onClose={() => setPickerLine(null)}
          onSelect={source => {
            setPicked(prev => ({ ...prev, [pickerLine.inventory_item_id]: source }))
            setError(null)
            setPickerLine(null)
          }}
        />
      )}
    </>
  )
}
