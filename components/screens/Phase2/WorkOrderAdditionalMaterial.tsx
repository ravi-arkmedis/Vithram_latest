'use client'

import React, { useEffect, useRef, useState } from 'react'
import useSWR from 'swr'
import { AlertTriangle, X } from 'lucide-react'
import type { AddlRequest } from '@/lib/wo-additional-material'

type PlanLine = { inventory_item_id: string; item_code: string | null; item_name: string | null; planned_qty: number | null; uom: string }
type Replacement = { grn_line_item_id: string; grn_number: string | null; jo_number: string | null; non_reusable_qty: number }
type Detail = {
  setup_required: boolean
  message?: string
  wo_status: string | null
  can_request: boolean
  blocker: string | null
  plan: PlanLine[]
  replacements: Replacement[]
  replacements_error: string | null
  requests: AddlRequest[]
}

const PURPOSES = ['Replacement', 'Original material insufficient'] as const

const fetcher = async (url: string) => {
  const res = await fetch(url, { cache: 'no-store' })
  const body = await res.json().catch(() => null)
  if (!res.ok) throw new Error(body?.error || `Request failed (${res.status}).`)
  return body
}

const fmtDateTime = (v: string | null) => {
  if (!v) return '—'
  const d = new Date(v.length <= 10 ? `${v}T00:00:00` : v)
  return Number.isNaN(d.getTime())
    ? v
    : v.length <= 10
      ? d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
      : d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })
}

const statusClass: Record<string, string> = {
  Pending: 'bg-amber-100 text-amber-800',
  Issued: 'bg-green-100 text-green-800',
  Cancelled: 'bg-gray-100 text-gray-600',
}

const th = 'px-3 py-2 text-left text-[11px] font-semibold text-gray-600 border-b border-gray-200 whitespace-nowrap'

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-3xl bg-white rounded-lg shadow-xl flex flex-col max-h-[88vh]">
        <div className="flex items-center justify-between px-5 py-3 border-b border-gray-200">
          <h2 className="text-sm font-bold text-gray-900">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 rounded hover:bg-gray-100 text-gray-500">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="overflow-auto px-5 py-4">{children}</div>
      </div>
    </div>
  )
}

function RequestForm({
  workOrderId,
  detail,
  editing,
  onClose,
  onDone,
}: {
  workOrderId: string
  detail: Detail
  editing: AddlRequest | null
  onClose: () => void
  onDone: () => Promise<void>
}) {
  const [purpose, setPurpose] = useState<string>(editing?.purpose ?? '')
  const [replacementId, setReplacementId] = useState<string>('')
  const [reason, setReason] = useState(editing?.reason ?? '')
  const [changeReason, setChangeReason] = useState('')
  const [qty, setQty] = useState<Record<string, string>>(() =>
    Object.fromEntries((editing?.lines ?? []).map(l => [l.inventory_item_id, String(l.qty)])),
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submitting = useRef(false)
  const requestKey = useRef(crypto.randomUUID())

  // While editing, the request's own replacement entry is still selectable even though it is no longer "outstanding".
  const options: Replacement[] = [...detail.replacements]
  useEffect(() => {
    if (editing?.purpose === 'Replacement' && editing.replacement_grn_number) {
      const match = detail.replacements.find(r => r.grn_number === editing.replacement_grn_number && r.jo_number === editing.replacement_jo_number)
      if (match) setReplacementId(match.grn_line_item_id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const keptLink = editing?.purpose === 'Replacement' && editing.replacement_grn_number
  const submit = async () => {
    if (submitting.current) return
    setError(null)
    if (!purpose) return setError('Choose a purpose for the request.')
    if (purpose === 'Replacement' && !replacementId && !keptLink) return setError('Select the Replacement Required entry this request is for.')
    if (!reason.trim()) return setError('Enter a reason for the request.')
    const lines = detail.plan.filter(p => (qty[p.inventory_item_id] ?? '').trim() !== '').map(p => ({ inventory_item_id: p.inventory_item_id, qty: qty[p.inventory_item_id] }))
    if (lines.length === 0) return setError('Enter an additional quantity for at least one material.')
    if (editing && !changeReason.trim()) return setError('Enter a reason for the change.')
    submitting.current = true
    setBusy(true)
    try {
      const res = await fetch(
        editing ? `/api/work-orders/${workOrderId}/additional-material-requests/${editing.id}` : `/api/work-orders/${workOrderId}/additional-material-requests`,
        {
          method: editing ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: editing ? 'edit' : undefined,
            request_key: requestKey.current,
            version: editing?.version,
            purpose,
            replacement_grn_line_item_id: purpose === 'Replacement' ? replacementId || null : null,
            reason,
            change_reason: changeReason,
            lines,
          }),
        },
      )
      const body = await res.json().catch(() => null)
      if (!res.ok) {
        setError(body?.error ?? `The request could not be saved (${res.status}). Nothing was saved.`)
        await onDone()
        return
      }
      await onDone()
      onClose()
    } catch {
      setError('The result could not be confirmed. Reload the section to check whether it was saved; retrying is safe.')
      await onDone()
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  const input = 'w-full border border-gray-300 rounded px-2 py-1.5 text-xs text-gray-900 bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400'
  return (
    <Modal title={editing ? `Edit Additional Material Request #${editing.request_no}` : 'Request Additional Material'} onClose={busy ? () => {} : onClose}>
      <div className="space-y-3 text-xs">
        <label className="block">
          <span className="block font-semibold text-gray-700 mb-1">Purpose</span>
          <select value={purpose} onChange={e => setPurpose(e.target.value)} className={input} disabled={busy}>
            <option value="">Select purpose</option>
            {PURPOSES.map(p => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </label>

        {purpose === 'Replacement' && (
          <label className="block">
            <span className="block font-semibold text-gray-700 mb-1">Replacement Required entry</span>
            <select value={replacementId} onChange={e => setReplacementId(e.target.value)} className={input} disabled={busy}>
              <option value="">{keptLink && !replacementId ? `Keep current: ${editing?.replacement_grn_number} (${editing?.replacement_jo_number})` : 'Select GRN / Job Order'}</option>
              {options.map(r => (
                <option key={r.grn_line_item_id} value={r.grn_line_item_id}>
                  {r.grn_number ?? '—'} · {r.jo_number ?? '—'} · Non-reusable {r.non_reusable_qty}
                </option>
              ))}
            </select>
            {detail.replacements_error && <span className="block text-red-700 mt-1">{detail.replacements_error}</span>}
            {!detail.replacements_error && options.length === 0 && !keptLink && (
              <span className="block text-gray-500 mt-1">No Replacement Required entry is outstanding on this Work Order.</span>
            )}
          </label>
        )}

        <div>
          <span className="block font-semibold text-gray-700 mb-1">Materials needed (extra quantity only)</span>
          <div className="border border-gray-200 rounded overflow-auto">
            <table className="w-full border-collapse">
              <thead className="bg-gray-100">
                <tr>{['Item Code', 'Item Name', 'Planned Qty', 'UOM', 'Additional Qty'].map(h => <th key={h} scope="col" className={th}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {detail.plan.map(p => (
                  <tr key={p.inventory_item_id} className="border-b border-gray-100 last:border-b-0">
                    <td className="px-3 py-2 font-mono text-gray-600">{p.item_code ?? '—'}</td>
                    <td className="px-3 py-2 text-gray-900">{p.item_name ?? '—'}</td>
                    <td className="px-3 py-2 text-gray-600">{p.planned_qty ?? '—'}</td>
                    <td className="px-3 py-2 text-gray-600">{p.uom}</td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`Additional quantity for ${p.item_code ?? 'material'}`}
                        value={qty[p.inventory_item_id] ?? ''}
                        onChange={e => setQty(prev => ({ ...prev, [p.inventory_item_id]: e.target.value }))}
                        disabled={busy}
                        className="w-28 border border-gray-300 rounded px-2 py-1 text-xs bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-gray-500 mt-1">Leave a material empty if no extra is needed. This does not change the Work Order plan.</p>
        </div>

        <label className="block">
          <span className="block font-semibold text-gray-700 mb-1">Reason</span>
          <textarea value={reason} onChange={e => setReason(e.target.value)} rows={2} maxLength={1000} className={input} disabled={busy} />
        </label>
        {editing && (
          <label className="block">
            <span className="block font-semibold text-gray-700 mb-1">Reason for this change</span>
            <textarea value={changeReason} onChange={e => setChangeReason(e.target.value)} rows={2} maxLength={1000} className={input} disabled={busy} />
          </label>
        )}

        {error && <p role="alert" className="text-red-700 bg-red-50 rounded px-3 py-2">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} disabled={busy} className="px-3 py-1.5 border border-gray-300 rounded text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => { void submit() }}
            disabled={busy}
            className="px-3 py-1.5 rounded bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {busy ? 'Saving...' : editing ? 'Save Changes' : 'Send Request to Stores'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

function CancelForm({ workOrderId, request, onClose, onDone }: { workOrderId: string; request: AddlRequest; onClose: () => void; onDone: () => Promise<void> }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submitting = useRef(false)
  const submit = async () => {
    if (submitting.current) return
    if (!reason.trim()) return setError('Enter a reason for cancelling.')
    submitting.current = true
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(`/api/work-orders/${workOrderId}/additional-material-requests/${request.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'cancel', version: request.version, change_reason: reason }),
      })
      const body = await res.json().catch(() => null)
      if (!res.ok) {
        setError(body?.error ?? `The request could not be cancelled (${res.status}).`)
        await onDone()
        return
      }
      await onDone()
      onClose()
    } catch {
      setError('The result could not be confirmed. Reload the section to check the request state.')
      await onDone()
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }
  return (
    <Modal title={`Cancel Request #${request.request_no}`} onClose={busy ? () => {} : onClose}>
      <div className="space-y-3 text-xs">
        <p className="text-gray-600">Cancelling releases the request. Nothing was issued, so no stock is affected.</p>
        <label className="block">
          <span className="block font-semibold text-gray-700 mb-1">Reason</span>
          <textarea value={reason} onChange={e => setReason(e.target.value)} rows={2} maxLength={1000} disabled={busy} className="w-full border border-gray-300 rounded px-2 py-1.5 text-xs bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400" />
        </label>
        {error && <p role="alert" className="text-red-700 bg-red-50 rounded px-3 py-2">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className="px-3 py-1.5 border border-gray-300 rounded text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50">Keep Request</button>
          <button type="button" onClick={() => { void submit() }} disabled={busy} className="px-3 py-1.5 rounded bg-red-600 text-white font-semibold hover:bg-red-700 disabled:opacity-50">
            {busy ? 'Cancelling...' : 'Cancel Request'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

function HistoryList({ request }: { request: AddlRequest }) {
  return (
    <ul className="space-y-1 text-[11px] text-gray-600">
      {request.history.map(h => (
        <li key={h.id}>
          <span className="font-semibold text-gray-800">{h.action}</span> · {h.acted_by_name ?? '—'} · {fmtDateTime(h.acted_at)}
          {h.reason ? <> · {h.reason}</> : null}
          {h.action === 'Edited' && h.old_values ? (
            <span className="block text-gray-500">
              Before: {summarise(h.old_values)}
              {' → '}After: {summarise(h.new_values)}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  )
}

function summarise(v: unknown): string {
  const o = (v ?? {}) as { purpose?: string; reason?: string; lines?: { item_code: string | null; qty: number; uom: string }[] }
  const lines = (o.lines ?? []).map(l => `${l.item_code ?? '—'} ${l.qty} ${l.uom}`).join(', ')
  return `${o.purpose ?? '—'}; ${lines || 'no lines'}; reason: ${o.reason ?? '—'}`
}

// Production's view of additional material for ONE saved Work Order. Requesting never reserves, issues or changes the
// plan; Stores issues the material and the Work Order's reservation grows only then.
export default function WorkOrderAdditionalMaterial({ workOrderId }: { workOrderId: string }) {
  const { data, error, isLoading, mutate } = useSWR<Detail>(`/api/work-orders/${workOrderId}/additional-material-requests`, fetcher, { revalidateOnFocus: false })
  const [formOpen, setFormOpen] = useState<AddlRequest | 'new' | null>(null)
  const [cancelling, setCancelling] = useState<AddlRequest | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)

  const reload = async () => { await mutate() }

  return (
    <section aria-label="Additional Material Requests" className="mt-4 border border-gray-200 rounded-lg bg-white">
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-gray-200">
        <div>
          <h3 className="text-xs font-bold text-gray-900">Additional Material Requests</h3>
          <p className="text-[11px] text-gray-500">Ask Stores for extra material on this Work Order. The original plan is not changed.</p>
        </div>
        <button
          type="button"
          disabled={!data || data.setup_required || !data.can_request}
          title={data?.blocker ?? undefined}
          onClick={() => setFormOpen('new')}
          className="px-3 py-1.5 rounded bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          Request Additional Material
        </button>
      </div>

      <div className="px-4 py-3 space-y-2">
        {error ? (
          <div role="alert" className="flex items-start gap-2 text-xs text-red-700 bg-red-50 rounded px-3 py-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Additional material requests could not be loaded. {error.message}</span>
          </div>
        ) : isLoading || !data ? (
          <p className="text-xs text-gray-500">Loading...</p>
        ) : data.setup_required ? (
          <p role="status" className="text-xs text-amber-800 bg-amber-50 rounded px-3 py-2">{data.message}</p>
        ) : (
          <>
            {data.blocker && <p className="text-xs text-gray-600 bg-gray-50 rounded px-3 py-2">{data.blocker}</p>}
            {data.requests.length === 0 ? (
              <p className="text-xs text-gray-500">No additional material has been requested for this Work Order.</p>
            ) : (
              <div className="border border-gray-200 rounded overflow-auto">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-gray-100">
                    <tr>{['#', 'Purpose', 'Replacement For', 'Materials', 'Reason', 'Status', 'Requested', 'Issued', ''].map((h, i) => <th key={i} scope="col" className={th}>{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {data.requests.map(r => (
                      <React.Fragment key={r.id}>
                        <tr className="border-b border-gray-100 align-top">
                          <td className="px-3 py-2 font-mono text-gray-700">{r.request_no}</td>
                          <td className="px-3 py-2 text-gray-800">{r.purpose}</td>
                          <td className="px-3 py-2 text-gray-600">{r.replacement_grn_number ? `${r.replacement_grn_number} · ${r.replacement_jo_number ?? '—'}` : '—'}</td>
                          <td className="px-3 py-2 text-gray-900">
                            {r.lines.map(l => (
                              <div key={l.line_no}>{l.item_code ?? '—'} · {l.qty} {l.uom}</div>
                            ))}
                          </td>
                          <td className="px-3 py-2 text-gray-700 max-w-[14rem] break-words">{r.reason}</td>
                          <td className="px-3 py-2">
                            <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${statusClass[r.status] ?? 'bg-gray-100 text-gray-600'}`}>{r.status}</span>
                          </td>
                          <td className="px-3 py-2 text-gray-600">{r.requested_by_name ?? '—'}<br />{fmtDateTime(r.requested_at)}</td>
                          <td className="px-3 py-2 text-gray-600">
                            {r.status === 'Issued' ? (
                              <>
                                {fmtDateTime(r.issue_date)}
                                {r.issued_lines.map((l, i) => (
                                  <div key={i} className="font-mono text-[11px]">{l.item_code ?? '—'} · {l.issued_qty} {l.uom ?? ''} · {l.grn_number ?? '—'} · Heat {l.heat_no ?? '—'}</div>
                                ))}
                              </>
                            ) : '—'}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            {r.status === 'Pending' && (
                              <>
                                <button type="button" onClick={() => setFormOpen(r)} className="text-blue-700 font-medium hover:underline mr-2">Edit</button>
                                <button type="button" onClick={() => setCancelling(r)} className="text-red-700 font-medium hover:underline mr-2">Cancel</button>
                              </>
                            )}
                            <button type="button" onClick={() => setExpanded(expanded === r.id ? null : r.id)} className="text-gray-600 hover:underline">
                              {expanded === r.id ? 'Hide History' : 'History'}
                            </button>
                          </td>
                        </tr>
                        {expanded === r.id && (
                          <tr className="border-b border-gray-100 bg-gray-50">
                            <td colSpan={9} className="px-3 py-2"><HistoryList request={r} /></td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>

      {formOpen && data && !data.setup_required && (
        <RequestForm
          workOrderId={workOrderId}
          detail={data}
          editing={formOpen === 'new' ? null : formOpen}
          onClose={() => setFormOpen(null)}
          onDone={reload}
        />
      )}
      {cancelling && <CancelForm workOrderId={workOrderId} request={cancelling} onClose={() => setCancelling(null)} onDone={reload} />}
    </section>
  )
}
