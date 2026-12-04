'use client'

import React, { useEffect, useRef, useState } from 'react'
import useSWR, { mutate as globalMutate } from 'swr'
import { AlertTriangle, CheckCircle2 } from 'lucide-react'
import SelectSourceDialog, { type IssueLineTarget, type IssueSource } from './SelectSourceDialog'
import StoresAdditionalIssue from './StoresAdditionalIssue'
import StoresCorrectIssueDialog from './StoresCorrectIssueDialog'
import StoresIssueHistory, { type IssueHistoryEntry } from './StoresIssueHistory'

type MaterialLine = {
  inventory_item_id: string | null
  item_code: string | null
  item_name: string | null
  planned_qty: number | null
  uom: string | null
}

type SavedIssue = {
  id: string
  issue_date: string
  issued_by_name: string | null
  recorded_at: string
  correction_version: number | null
  can_correct: boolean
  correction_blocked_reason: string | null
  history: IssueHistoryEntry[] | null
  history_unavailable: string | null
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

type Detail = {
  wo_id: string
  wo_number: string
  status: string
  amendment_no: number
  lines: MaterialLine[]
  issue: SavedIssue | null
  issue_unavailable: string | null
}

const fetcher = async (url: string) => {
  const res = await fetch(url, { cache: 'no-store' })
  const body = await res.json().catch(() => null)
  if (!res.ok) throw new Error(body?.error || `Request failed (${res.status}).`)
  return body
}

const formatDate = (value: string | null) => {
  if (!value) return '—'
  const d = new Date(value.length <= 10 ? `${value}T00:00:00` : value)
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

const formatDateTime = (value: string | null) => {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime())
    ? value
    : d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })
}

const todayIst = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

const th = 'text-left px-3 py-2 font-semibold text-gray-600 border-b border-gray-200'

interface Props {
  woId: string
  woNumber: string | null
}

// Render with key={woId} so a pending choice made for one Work Order never carries to another.
export default function StoresIssueMaterials({ woId, woNumber }: Props) {
  const { data, error, isLoading, mutate } = useSWR<Detail>(`/api/stores/issue-requests/${woId}`, fetcher)

  const [picked, setPicked] = useState<Record<string, IssueSource>>({})
  const [pickedForAmendment, setPickedForAmendment] = useState<number | null>(null)
  const [pickerLine, setPickerLine] = useState<IssueLineTarget | null>(null)
  const [issueDate, setIssueDate] = useState(todayIst())
  const [busy, setBusy] = useState(false)
  const [correcting, setCorrecting] = useState(false)
  const [savedNotice, setSavedNotice] = useState<string | null>(null)
  const [message, setMessage] = useState<{ kind: 'error' | 'notice'; text: string } | null>(null)
  const submitting = useRef(false)
  const requestId = useRef<string>(crypto.randomUUID())

  // A changed plan invalidates every pending choice: the Planned Qty each source was checked against is no longer current.
  useEffect(() => {
    if (!data) return
    if (pickedForAmendment !== null && pickedForAmendment !== data.amendment_no && Object.keys(picked).length > 0) {
      setPicked({})
      setMessage({ kind: 'notice', text: 'The Work Order material plan changed. Review the current plan and select the sources again.' })
    }
    setPickedForAmendment(data.amendment_no)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.amendment_no])

  if (error) {
    return (
      <div role="alert" className="flex items-start gap-2 text-xs text-red-700 bg-red-50 rounded px-3 py-2">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
        <span>Material lines could not be loaded. {error.message}</span>
      </div>
    )
  }
  if (isLoading || !data) return <p className="text-xs text-gray-500">Loading material lines...</p>

  const { issue, lines } = data

  if (issue) {
    return (
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-xs text-green-800 bg-green-50 border border-green-200 rounded px-3 py-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="flex-1">
            Material issued and reserved for Production. Issue Date <span className="font-semibold">{formatDate(issue.issue_date)}</span>
            {' · '}Issued by {issue.issued_by_name ?? '—'}{' · '}Recorded {formatDateTime(issue.recorded_at)}
          </span>
          {issue.can_correct && issue.correction_version !== null && (
            <button
              type="button"
              onClick={() => { setSavedNotice(null); setCorrecting(true) }}
              className="shrink-0 px-2.5 py-1 rounded border border-green-300 bg-white text-green-800 font-semibold hover:bg-green-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-green-500"
            >
              Correct Issue
            </button>
          )}
        </div>
        {savedNotice && <p role="status" className="text-xs text-green-800 bg-green-50 rounded px-3 py-2">{savedNotice}</p>}
        {!issue.can_correct && issue.correction_blocked_reason && (
          <p role="status" className="text-xs text-amber-800 bg-amber-50 rounded px-3 py-2">{issue.correction_blocked_reason}</p>
        )}
        <div className="max-h-48 overflow-auto border border-gray-200 rounded">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-gray-100 sticky top-0">
              <tr>
                {['Item Code', 'Item Name', 'Issued Qty', 'UOM', 'GRN Number', 'Heat Number'].map(h => (
                  <th key={h} scope="col" className={th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {issue.lines.map(l => (
                <tr key={l.line_no} className="border-b border-gray-100 last:border-b-0">
                  <td className="px-3 py-2 font-mono text-gray-600">{l.item_code ?? '—'}</td>
                  <td className="px-3 py-2 font-medium text-gray-900">{l.item_name ?? '—'}</td>
                  <td className="px-3 py-2 text-gray-900">{l.issued_qty}</td>
                  <td className="px-3 py-2 text-gray-600">{l.uom ?? '—'}</td>
                  <td className="px-3 py-2 font-mono text-gray-700">{l.grn_number ?? '—'}</td>
                  <td className="px-3 py-2 font-mono text-gray-900">{l.heat_no ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <StoresIssueHistory entries={issue.history} unavailable={issue.history_unavailable} />
        <StoresAdditionalIssue woId={woId} />
        {correcting && issue.can_correct && issue.correction_version !== null && (
          <StoresCorrectIssueDialog
            woId={woId}
            woNumber={data.wo_number}
            issue={{ ...issue, correction_version: issue.correction_version }}
            onClose={() => setCorrecting(false)}
            onReload={async () => { await mutate() }}
            checkSaved={async openedVersion => {
              const fresh = await mutate()
              return (fresh?.issue?.correction_version ?? openedVersion) > openedVersion
            }}
            onSaved={async () => {
              setCorrecting(false)
              await mutate()
              // Inventory views read the same reservation rows; refresh any that are open.
              await globalMutate(key => typeof key === 'string' && key.startsWith('/api/inventory'))
              setSavedNotice('Correction saved. The original recording is kept in History.')
            }}
          />
        )}
      </div>
    )
  }

  if (lines.length === 0) return <p className="text-xs text-gray-500">No raw materials are planned on this Work Order.</p>

  const lineReady = (l: MaterialLine) => !!l.inventory_item_id && l.planned_qty !== null && l.planned_qty > 0 && !!l.uom
  const planComplete = lines.every(lineReady)
  const allSelected = planComplete && lines.every(l => picked[l.inventory_item_id as string])
  const status = String(data.status ?? '').trim().toLowerCase()
  const statusOk = status === 'released' || status === 'in process'
  const blocker = data.issue_unavailable
    ? data.issue_unavailable
    : !statusOk
      ? `Material cannot be issued while the Work Order is ${data.status}.`
      : !planComplete
        ? 'Every planned material needs an Item, a Planned Qty and a UOM before it can be issued.'
        : null
  const canConfirm = !blocker && allSelected && !!issueDate && !busy

  const confirm = async () => {
    if (submitting.current || !canConfirm) return
    submitting.current = true
    setBusy(true)
    setMessage(null)
    try {
      const res = await fetch(`/api/stores/issue-requests/${woId}/issue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request_id: requestId.current,
          issue_date: issueDate,
          amendment_no: data.amendment_no,
          selections: lines.map(l => ({
            inventory_item_id: l.inventory_item_id,
            stock_source_id: picked[l.inventory_item_id as string].stock_source_id,
          })),
        }),
      })
      const body = await res.json().catch(() => null)
      if (!res.ok) {
        if (body?.code === 'STALE_PLAN') setPicked({})
        setMessage({ kind: 'error', text: body?.error ?? `The issue could not be confirmed (${res.status}). Nothing was issued.` })
        await mutate()
        return
      }
      setPicked({})
      await mutate()
    } catch {
      // The outcome is unknown: read the saved state before anyone retries. The same request id makes a retry safe.
      const fresh = await mutate()
      if (!fresh?.issue) {
        setMessage({ kind: 'error', text: 'The result could not be confirmed. The saved issue was checked and nothing is recorded yet. You can retry safely.' })
      }
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      <div className="max-h-56 overflow-auto border border-gray-200 rounded">
        <table className="w-full text-xs border-collapse">
          <thead className="bg-gray-100 sticky top-0">
            <tr>
              {['Item Code', 'Item Name', 'Planned Qty', 'UOM', 'GRN Number', 'Heat Number', 'Source'].map(h => (
                <th key={h} scope="col" className={th}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => {
              const choice = l.inventory_item_id ? picked[l.inventory_item_id] : undefined
              return (
                <tr key={`${l.inventory_item_id ?? 'row'}-${i}`} className="border-b border-gray-100 last:border-b-0">
                  <td className="px-3 py-2 font-mono text-gray-600">{l.item_code ?? '—'}</td>
                  <td className="px-3 py-2 font-medium text-gray-900">{l.item_name ?? '—'}</td>
                  <td className="px-3 py-2 text-gray-900">{l.planned_qty ?? '—'}</td>
                  <td className="px-3 py-2 text-gray-600">{l.uom ?? '—'}</td>
                  <td className="px-3 py-2 font-mono text-gray-700">{choice?.grn_number ?? '—'}</td>
                  <td className="px-3 py-2 font-mono text-gray-900">{choice?.heat_no ?? '—'}</td>
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      disabled={!lineReady(l) || busy || !!data.issue_unavailable}
                      onClick={() =>
                        setPickerLine({
                          inventory_item_id: l.inventory_item_id as string,
                          item_code: l.item_code,
                          item_name: l.item_name,
                          planned_qty: l.planned_qty as number,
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

      <div className="flex flex-wrap items-end gap-3">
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
        <button
          type="button"
          onClick={() => { void confirm() }}
          disabled={!canConfirm}
          className="px-3 py-1.5 rounded bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          {busy ? 'Confirming...' : 'Confirm Issue & Reserve'}
        </button>
      </div>

      <p className="text-xs text-gray-500">
        Confirm that all displayed material quantities have been handed to Production. These quantities will be reserved for this Work Order.
      </p>

      {blocker && (
        <p role="alert" className="text-xs text-red-700 bg-red-50 rounded px-3 py-2">{blocker}</p>
      )}
      {message && (
        <p
          role="alert"
          className={`text-xs rounded px-3 py-2 ${message.kind === 'error' ? 'text-red-700 bg-red-50' : 'text-amber-800 bg-amber-50'}`}
        >
          {message.text}
        </p>
      )}

      {pickerLine && (
        <SelectSourceDialog
          woId={woId}
          line={pickerLine}
          selectedSourceId={picked[pickerLine.inventory_item_id]?.stock_source_id ?? null}
          onClose={() => setPickerLine(null)}
          onSelect={source => {
            setPicked(prev => ({ ...prev, [pickerLine.inventory_item_id]: source }))
            setMessage(null)
            setPickerLine(null)
          }}
        />
      )}
    </div>
  )
}
