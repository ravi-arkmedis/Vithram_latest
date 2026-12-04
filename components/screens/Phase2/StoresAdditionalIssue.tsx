'use client'

import React, { useRef, useState } from 'react'
import useSWR, { mutate as globalMutate } from 'swr'
import { AlertTriangle } from 'lucide-react'
import SelectSourceDialog, { type IssueLineTarget, type IssueSource } from './SelectSourceDialog'
import type { AddlRequest } from '@/lib/wo-additional-material'

type Detail = {
  setup_required: boolean
  message?: string
  wo_status: string | null
  original_issued: boolean
  original_issue_date: string | null
  original_heats: Record<string, string[]>
  today: string
  requests: AddlRequest[]
}

const fetcher = async (url: string) => {
  const res = await fetch(url, { cache: 'no-store' })
  const body = await res.json().catch(() => null)
  if (!res.ok) throw new Error(body?.error || `Request failed (${res.status}).`)
  return body
}

const fmt = (v: string | null) => {
  if (!v) return '—'
  const d = new Date(v.length <= 10 ? `${v}T00:00:00` : v)
  if (Number.isNaN(d.getTime())) return v
  return v.length <= 10
    ? d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    : d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })
}

const th = 'text-left px-3 py-2 font-semibold text-gray-600 border-b border-gray-200'
const statusClass: Record<string, string> = {
  Pending: 'bg-amber-100 text-amber-800',
  Issued: 'bg-green-100 text-green-800',
  Cancelled: 'bg-gray-100 text-gray-600',
}

function PendingRequest({ woId, request, detail, onChanged }: { woId: string; request: AddlRequest; detail: Detail; onChanged: () => Promise<void> }) {
  const [picked, setPicked] = useState<Record<string, IssueSource>>({})
  const [pickerLine, setPickerLine] = useState<IssueLineTarget | null>(null)
  const [issueDate, setIssueDate] = useState(detail.today)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const submitting = useRef(false)
  const issueKey = useRef(crypto.randomUUID())

  const minDate = detail.original_issue_date
  const dateOk = !!issueDate && issueDate <= detail.today && (!minDate || issueDate >= minDate)
  const allSelected = request.lines.every(l => picked[l.inventory_item_id])
  const canConfirm = allSelected && dateOk && !busy

  const confirm = async () => {
    if (submitting.current || !canConfirm) return
    submitting.current = true
    setBusy(true)
    setMessage(null)
    try {
      const res = await fetch(`/api/stores/issue-requests/${woId}/additional/issue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request_id: request.id,
          issue_key: issueKey.current,
          issue_date: issueDate,
          version: request.version,
          selections: request.lines.map(l => ({ inventory_item_id: l.inventory_item_id, stock_source_id: picked[l.inventory_item_id].stock_source_id })),
        }),
      })
      const body = await res.json().catch(() => null)
      if (!res.ok) {
        setPicked({})
        setMessage(body?.error ?? `The issue could not be confirmed (${res.status}). Nothing was issued.`)
        await onChanged()
        return
      }
      await onChanged()
      await globalMutate(key => typeof key === 'string' && (key.startsWith('/api/inventory') || key.startsWith(`/api/stores/issue-requests/${woId}`)))
    } catch {
      // The outcome is unknown: read the saved state first. The same issue key makes a retry safe.
      await onChanged()
      setMessage('The result could not be confirmed. The saved state was reloaded; if the request still shows Pending, you can retry safely.')
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2">
      <div className="max-h-56 overflow-auto border border-gray-200 rounded">
        <table className="w-full text-xs border-collapse">
          <thead className="bg-gray-100 sticky top-0">
            <tr>
              {['Item Code', 'Item Name', 'Additional Qty', 'UOM', 'Original Heat', 'GRN Number', 'Heat Number', 'Source'].map(h => (
                <th key={h} scope="col" className={th}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {request.lines.map(l => {
              const choice = picked[l.inventory_item_id]
              return (
                <tr key={l.line_no} className="border-b border-gray-100 last:border-b-0">
                  <td className="px-3 py-2 font-mono text-gray-600">{l.item_code ?? '—'}</td>
                  <td className="px-3 py-2 font-medium text-gray-900">{l.item_name ?? '—'}</td>
                  <td className="px-3 py-2 text-gray-900">{l.qty}</td>
                  <td className="px-3 py-2 text-gray-600">{l.uom}</td>
                  <td className="px-3 py-2 font-mono text-gray-700">{(detail.original_heats[l.inventory_item_id] ?? []).join(', ') || '—'}</td>
                  <td className="px-3 py-2 font-mono text-gray-700">{choice?.grn_number ?? '—'}</td>
                  <td className="px-3 py-2 font-mono text-gray-900">{choice?.heat_no ?? '—'}</td>
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setPickerLine({ inventory_item_id: l.inventory_item_id, item_code: l.item_code, item_name: l.item_name, planned_qty: l.qty, uom: l.uom })}
                      className="px-2.5 py-1 rounded border border-blue-300 text-blue-700 font-medium hover:bg-blue-50 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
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
            min={minDate ?? undefined}
            max={detail.today}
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
      {!dateOk && issueDate && (
        <p role="alert" className="text-xs text-red-700">
          The Issue Date cannot be in the future{minDate ? ` or before the original issue date (${fmt(minDate)})` : ''}.
        </p>
      )}
      {message && <p role="alert" className="text-xs text-red-700 bg-red-50 rounded px-3 py-2">{message}</p>}

      {pickerLine && (
        <SelectSourceDialog
          woId={woId}
          line={pickerLine}
          qtyLabel="Additional Qty"
          sourcesUrl={`/api/stores/issue-requests/${woId}/additional/sources?request_id=${request.id}&inventory_item_id=${pickerLine.inventory_item_id}`}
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

// Stores' view of Production's additional material requests. The original issue above stays untouched; each request here is
// issued once, in full, from the same Heat the original issue used.
export default function StoresAdditionalIssue({ woId }: { woId: string }) {
  const { data, error, isLoading, mutate } = useSWR<Detail>(`/api/stores/issue-requests/${woId}/additional`, fetcher, { revalidateOnFocus: false })
  const reload = async () => { await mutate() }

  if (error) {
    return (
      <div role="alert" className="flex items-start gap-2 text-xs text-red-700 bg-red-50 rounded px-3 py-2">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
        <span>Additional material requests could not be loaded. {error.message}</span>
      </div>
    )
  }
  if (isLoading || !data) return null
  if (data.setup_required) return null
  if (data.requests.length === 0) return null

  return (
    <section aria-label="Additional Material Requests" className="border border-gray-200 rounded-lg">
      <div className="px-3 py-2 border-b border-gray-200 bg-gray-50">
        <h3 className="text-xs font-bold text-gray-900">Additional Material Requests</h3>
        <p className="text-[11px] text-gray-500">Raised by Production. Issue the full requested quantity from the same Heat as the original issue.</p>
      </div>
      <div className="p-3 space-y-4">
        {data.requests.map(r => (
          <div key={r.id} className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-700">
              <span className="font-semibold text-gray-900">Request #{r.request_no}</span>
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${statusClass[r.status] ?? 'bg-gray-100 text-gray-600'}`}>{r.status}</span>
              <span>{r.purpose}</span>
              {r.replacement_grn_number && <span className="text-gray-500">· For {r.replacement_grn_number} / {r.replacement_jo_number ?? '—'}</span>}
              <span className="text-gray-500">· Requested by {r.requested_by_name ?? '—'}, {fmt(r.requested_at)}</span>
            </div>
            <p className="text-xs text-gray-600">Reason: {r.reason}</p>
            {r.status === 'Pending' ? (
              data.original_issued ? (
                <PendingRequest key={`${r.id}-${r.version}`} woId={woId} request={r} detail={data} onChanged={reload} />
              ) : (
                <p className="text-xs text-amber-800 bg-amber-50 rounded px-3 py-2">The original issue must be confirmed first.</p>
              )
            ) : r.status === 'Issued' ? (
              <div className="border border-gray-200 rounded overflow-auto">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-gray-100">
                    <tr>{['Item Code', 'Item Name', 'Issued Qty', 'UOM', 'GRN Number', 'Heat Number', 'Issue Date'].map(h => <th key={h} scope="col" className={th}>{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {r.issued_lines.map((l, i) => (
                      <tr key={i} className="border-b border-gray-100 last:border-b-0">
                        <td className="px-3 py-2 font-mono text-gray-600">{l.item_code ?? '—'}</td>
                        <td className="px-3 py-2 text-gray-900">{l.item_name ?? '—'}</td>
                        <td className="px-3 py-2 text-gray-900">{l.issued_qty}</td>
                        <td className="px-3 py-2 text-gray-600">{l.uom ?? '—'}</td>
                        <td className="px-3 py-2 font-mono text-gray-700">{l.grn_number ?? '—'}</td>
                        <td className="px-3 py-2 font-mono text-gray-900">{l.heat_no ?? '—'}</td>
                        <td className="px-3 py-2 text-gray-600">{fmt(l.issue_date)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-gray-500">This request was cancelled. Nothing was issued.</p>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
