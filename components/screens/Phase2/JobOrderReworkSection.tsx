'use client'

import React, { useMemo, useRef, useState } from 'react'
import useSWR from 'swr'
import { Loader2, X } from 'lucide-react'
import { todayInIst } from '@/lib/work-order-header'

const fetcher = async (url: string) => {
  const res = await fetch(url)
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error ?? 'Could not load.')
  return json
}

function fmtDate(d?: string | null) {
  if (!d) return '—'
  const dt = new Date(String(d).length <= 10 ? `${d}T00:00:00` : d)
  if (Number.isNaN(dt.getTime())) return String(d)
  return dt.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' })
}
function fmtDateTime(d?: string | null) {
  if (!d) return '—'
  return new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })
}
const fmtQty = (n: number | null | undefined) => (n == null ? '—' : String(Math.round(Number(n) * 1000) / 1000))

function Label({ children }: { children: React.ReactNode }) {
  return <div className="text-xs text-gray-500 mb-1">{children}</div>
}
function ReadOnlyBox({ value }: { value: string }) {
  return <div className="w-full border border-gray-200 rounded px-2.5 py-1.5 text-xs text-gray-800 bg-gray-50 min-h-[30px]">{value || '—'}</div>
}

function Modal({ title, onClose, children, wide = false, busy = false }: {
  title: string; onClose: () => void; children: React.ReactNode; wide?: boolean; busy?: boolean
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className={`bg-white rounded-lg shadow-xl w-full ${wide ? 'max-w-3xl' : 'max-w-xl'} max-h-[90vh] overflow-y-auto p-5`}>
        <div className="flex items-start justify-between mb-3">
          <h2 className="text-sm font-bold text-gray-900">{title}</h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="text-gray-400 hover:text-gray-600 disabled:opacity-50">
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

type Source = { grn_line_id: string; grn_id: string; grn_number: string; grn_date: string; rework_reference: string | null; pending_qty: number }

// ─── Send for Rework popup ────────────────────────────────────────────────────
function SendForReworkDialog({ joId, context, sources, onClose, onSent }: {
  joId: string
  context: any
  sources: Source[]
  onClose: () => void
  onSent: () => void
}) {
  const today = todayInIst()
  const [sentDate, setSentDate] = useState(today)
  const [qtys, setQtys] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const requestKey = useRef<string>(crypto.randomUUID())
  const submitting = useRef(false)

  const selected = sources.filter(s => Number(qtys[s.grn_line_id] || 0) > 0)
  const total = Math.round(selected.reduce((sum, s) => sum + Number(qtys[s.grn_line_id] || 0), 0) * 1000) / 1000
  const earliest = selected.reduce((m, s) => (s.grn_date > m ? s.grn_date : m), '')

  async function handleSend() {
    if (submitting.current) return
    setError(null)
    for (const s of sources) {
      const raw = qtys[s.grn_line_id]
      if (raw === undefined || raw === '') continue
      const q = Number(raw)
      if (!Number.isFinite(q) || q < 0) return setError('Qty to Send cannot be negative.')
      if (q > s.pending_qty) return setError(`Qty to Send for ${s.grn_number} exceeds its Rework Pending Qty (${fmtQty(s.pending_qty)}).`)
    }
    if (total <= 0) return setError('Enter a Qty to Send greater than zero for at least one receipt.')
    if (!sentDate) return setError('Sent Date is required.')
    if (sentDate > today) return setError('Sent Date cannot be a future date.')
    if (earliest && sentDate < earliest) return setError(`Sent Date cannot be before the return date (${fmtDate(earliest)}) of a selected source GRN.`)

    submitting.current = true
    setSaving(true)
    try {
      const res = await fetch(`/api/job-orders/${joId}/rework-sendings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sent_date: sentDate,
          request_key: requestKey.current,
          sources: selected.map(s => ({ grn_line_id: s.grn_line_id, qty: Number(qtys[s.grn_line_id]) })),
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(json?.error ?? 'Could not record the sending. Nothing was sent.')
        return
      }
      onSent()
    } catch {
      setError('Could not record the sending. Check your connection and try again. Nothing was sent.')
    } finally {
      submitting.current = false
      setSaving(false)
    }
  }

  return (
    <Modal title="Send for Rework" onClose={onClose} busy={saving}>
      <div className="grid grid-cols-2 gap-3 mb-3">
        <div><Label>Job Order</Label><ReadOnlyBox value={context?.jo_number ?? ''} /></div>
        <div><Label>Work Order</Label><ReadOnlyBox value={context?.wo_number ?? ''} /></div>
        <div><Label>Component</Label><ReadOnlyBox value={[context?.component_code, context?.component_name].filter(Boolean).join(' — ')} /></div>
        <div><Label>UOM</Label><ReadOnlyBox value={context?.uom ?? ''} /></div>
        <div><Label>Process</Label><ReadOnlyBox value={context?.process ?? ''} /></div>
        <div><Label>Vendor</Label><ReadOnlyBox value={context?.vendor ?? ''} /></div>
      </div>

      <div className="mb-3">
        <Label>Sent Date *</Label>
        <input
          type="date"
          value={sentDate}
          max={today}
          min={earliest || undefined}
          onChange={e => setSentDate(e.target.value)}
          className="border border-gray-200 rounded px-2.5 py-1.5 text-xs text-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-400"
        />
      </div>

      <div className="border border-gray-200 rounded mb-3 overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-gray-50 text-gray-500">
            <tr>
              <th className="text-left font-medium px-2.5 py-1.5">GRN Number</th>
              <th className="text-right font-medium px-2.5 py-1.5">Rework Pending Qty</th>
              <th className="text-right font-medium px-2.5 py-1.5 w-36">Qty to Send</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {sources.length === 0 ? (
              <tr><td colSpan={3} className="px-2.5 py-4 text-center text-gray-400">No receipts with unsent rework quantity are available for this Job Order.</td></tr>
            ) : sources.map(s => (
              <tr key={s.grn_line_id}>
                <td className="px-2.5 py-1.5 text-gray-800">
                  {s.grn_number}
                  {s.rework_reference && <span className="ml-1 text-[10px] text-gray-400">(return of {s.rework_reference})</span>}
                </td>
                <td className="px-2.5 py-1.5 text-right text-gray-800">{fmtQty(s.pending_qty)}</td>
                <td className="px-2.5 py-1.5 text-right">
                  <input
                    type="number"
                    min="0"
                    max={s.pending_qty}
                    step="any"
                    value={qtys[s.grn_line_id] ?? ''}
                    onChange={e => setQtys(prev => ({ ...prev, [s.grn_line_id]: e.target.value }))}
                    aria-label={`Qty to send from ${s.grn_number}`}
                    className="w-28 border border-gray-200 rounded px-2 py-1 text-xs text-right focus:outline-none focus:ring-1 focus:ring-blue-400"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="text-xs text-gray-600 mb-2">Total Sent Qty: <span className="font-semibold text-gray-900">{fmtQty(total)}</span> {context?.uom ?? ''}</div>
      <p className="text-[10px] text-gray-400 mb-3">The Rework Reference is generated automatically when the sending is recorded.</p>

      {error && <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2 mb-3" role="alert">{error}</div>}

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} disabled={saving}
          className="px-3 py-1.5 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50 font-medium disabled:opacity-50">
          Cancel
        </button>
        <button type="button" onClick={handleSend} disabled={saving || sources.length === 0}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-medium hover:bg-blue-700 disabled:opacity-50">
          {saving && <Loader2 size={12} className="animate-spin" />} Send for Rework
        </button>
      </div>
    </Modal>
  )
}

// ─── Saved sending details (read-only) + Amend Rework Sending ─────────────────
function SendingDetailsDialog({ joId, reworkId, onClose, onChanged }: {
  joId: string; reworkId: string; onClose: () => void; onChanged: () => void
}) {
  const { data, error: loadError, mutate } = useSWR(`/api/job-orders/${joId}/rework-sendings/${reworkId}`, fetcher)
  const sending = data?.sending
  const ctx = data?.context
  const today = todayInIst()

  const [amending, setAmending] = useState(false)
  const [sentDate, setSentDate] = useState('')
  const [qtys, setQtys] = useState<Record<string, string>>({})
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const submitting = useRef(false)

  function startAmend() {
    if (!sending) return
    setSentDate(sending.sent_date)
    setQtys(Object.fromEntries(sending.sources.map((s: any) => [s.id, String(s.qty)])))
    setReason('')
    setError(null)
    setAmending(true)
  }

  const newTotal = useMemo(() => {
    if (!sending) return 0
    return Math.round(sending.sources.reduce((sum: number, s: any) => sum + Number(qtys[s.id] ?? s.qty), 0) * 1000) / 1000
  }, [sending, qtys])

  async function handleSave() {
    if (!sending || submitting.current) return
    setError(null)
    if (!reason.trim()) return setError('Enter the reason for the correction.')
    if (!sentDate) return setError('Sent Date is required.')
    if (sentDate > today) return setError('Sent Date cannot be a future date.')
    for (const s of sending.sources) {
      const q = Number(qtys[s.id])
      if (!Number.isFinite(q) || q <= 0) return setError(`Qty to Send for ${s.grn_number} must be greater than zero.`)
    }
    submitting.current = true
    setSaving(true)
    try {
      const res = await fetch(`/api/job-orders/${joId}/rework-sendings/${reworkId}/amend`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sent_date: sentDate,
          reason: reason.trim(),
          amendment_count: sending.amendment_count,
          sources: sending.sources.map((s: any) => ({ source_id: s.id, qty: Number(qtys[s.id]) })),
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(json?.error ?? 'Could not save the correction. Nothing was changed.')
        return
      }
      setAmending(false)
      await mutate()
      onChanged()
    } catch {
      setError('Could not save the correction. Check your connection and try again.')
    } finally {
      submitting.current = false
      setSaving(false)
    }
  }

  return (
    <Modal title={sending ? `Rework Sending ${sending.rework_reference}` : 'Rework Sending'} onClose={onClose} wide busy={saving}>
      {loadError && <div className="text-xs text-red-600">{loadError.message}</div>}
      {!data && !loadError && <div className="py-6 text-center text-xs text-gray-400"><Loader2 size={14} className="animate-spin inline mr-1" /> Loading...</div>}
      {sending && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div><Label>Rework Reference</Label><ReadOnlyBox value={sending.rework_reference} /></div>
            <div><Label>Job Order</Label><ReadOnlyBox value={ctx?.jo_number ?? ''} /></div>
            <div><Label>Work Order</Label><ReadOnlyBox value={ctx?.wo_number ?? ''} /></div>
            <div><Label>Component</Label><ReadOnlyBox value={sending.component_code ?? ''} /></div>
            <div><Label>Process</Label><ReadOnlyBox value={ctx?.process ?? ''} /></div>
            <div><Label>Vendor</Label><ReadOnlyBox value={ctx?.vendor ?? ''} /></div>
            <div>
              <Label>Sent Date</Label>
              {amending ? (
                <input type="date" value={sentDate} max={today} onChange={e => setSentDate(e.target.value)}
                  className="w-full border border-gray-200 rounded px-2.5 py-1.5 text-xs text-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-400" />
              ) : <ReadOnlyBox value={fmtDate(sending.sent_date)} />}
            </div>
            <div><Label>Sent Qty</Label><ReadOnlyBox value={`${fmtQty(amending ? newTotal : sending.sent_qty)} ${sending.uom ?? ''}`} /></div>
            <div><Label>Recorded by</Label><ReadOnlyBox value={`${sending.created_by_name ?? 'Unknown'} · ${fmtDateTime(sending.created_at)}`} /></div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div><Label>Total Received</Label><ReadOnlyBox value={fmtQty(sending.total_received)} /></div>
            <div><Label>Remaining to Receive</Label><ReadOnlyBox value={fmtQty(sending.remaining_to_receive)} /></div>
            <div><Label>Pending QC</Label><ReadOnlyBox value={fmtQty(sending.pending_qc)} /></div>
          </div>

          <div>
            <div className="text-xs font-semibold text-gray-700 mb-1">Source GRNs</div>
            <div className="border border-gray-200 rounded overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-gray-50 text-gray-500">
                  <tr>
                    <th className="text-left font-medium px-2.5 py-1.5">GRN Number</th>
                    <th className="text-left font-medium px-2.5 py-1.5">Return Date</th>
                    <th className="text-right font-medium px-2.5 py-1.5">Qty Taken</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {sending.sources.map((s: any) => (
                    <tr key={s.id}>
                      <td className="px-2.5 py-1.5">
                        <a href={`/dashboard/grn?open=${s.grn_id}`} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline">{s.grn_number}</a>
                        {s.source_reference && <span className="ml-1 text-[10px] text-gray-400">(return of {s.source_reference})</span>}
                      </td>
                      <td className="px-2.5 py-1.5 text-gray-600">{fmtDate(s.grn_date)}</td>
                      <td className="px-2.5 py-1.5 text-right">
                        {amending ? (
                          <input type="number" min="0" step="any" value={qtys[s.id] ?? ''}
                            onChange={e => setQtys(prev => ({ ...prev, [s.id]: e.target.value }))}
                            aria-label={`Qty to send from ${s.grn_number}`}
                            className="w-28 border border-gray-200 rounded px-2 py-1 text-xs text-right focus:outline-none focus:ring-1 focus:ring-blue-400" />
                        ) : fmtQty(s.qty)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold text-gray-700 mb-1">Return GRNs and QC results</div>
            <div className="border border-gray-200 rounded overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-gray-50 text-gray-500">
                  <tr>
                    <th className="text-left font-medium px-2.5 py-1.5">GRN</th>
                    <th className="text-left font-medium px-2.5 py-1.5">Date</th>
                    <th className="text-right font-medium px-2.5 py-1.5">Received</th>
                    <th className="text-left font-medium px-2.5 py-1.5">QC</th>
                    <th className="text-right font-medium px-2.5 py-1.5">Accepted</th>
                    <th className="text-right font-medium px-2.5 py-1.5">Rejected</th>
                    <th className="text-right font-medium px-2.5 py-1.5">Rework</th>
                    <th className="text-right font-medium px-2.5 py-1.5">Pending QC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {sending.returns.length === 0 ? (
                    <tr><td colSpan={8} className="px-2.5 py-4 text-center text-gray-400">No return GRN has been created against this sending yet.</td></tr>
                  ) : sending.returns.map((r: any) => (
                    <tr key={r.id} className={r.counted ? '' : 'text-gray-400'}>
                      <td className="px-2.5 py-1.5">
                        <a href={`/dashboard/grn?open=${r.id}`} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline">{r.grn_number ?? 'Draft'}</a>
                        {!r.counted && <span className="ml-1 text-[10px]">(Draft - not counted)</span>}
                      </td>
                      <td className="px-2.5 py-1.5">{fmtDate(r.grn_date)}</td>
                      <td className="px-2.5 py-1.5 text-right">{fmtQty(r.received_qty)}</td>
                      <td className="px-2.5 py-1.5">{r.qc_status}</td>
                      <td className="px-2.5 py-1.5 text-right">{fmtQty(r.accepted_qty)}</td>
                      <td className="px-2.5 py-1.5 text-right">{fmtQty(r.rejected_qty)}</td>
                      <td className="px-2.5 py-1.5 text-right">{fmtQty(r.rework_qty)}</td>
                      <td className="px-2.5 py-1.5 text-right">{r.counted ? fmtQty(r.pending_qc_qty) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {sending.amendments.length > 0 && (
            <div>
              <div className="text-xs font-semibold text-gray-700 mb-1">Amendment history</div>
              <ul className="border border-gray-200 rounded divide-y divide-gray-100">
                {sending.amendments.map((a: any) => (
                  <li key={a.id} className="px-2.5 py-1.5 text-xs">
                    <div className="flex justify-between gap-3">
                      <span className="font-semibold text-gray-800">Amendment {a.amendment_no} by {a.amended_by_name ?? 'Unknown'}</span>
                      <span className="text-[10px] text-gray-500">{fmtDateTime(a.amended_at)}</span>
                    </div>
                    <div className="text-gray-600">Reason: {a.reason}</div>
                    <div className="text-[10px] text-gray-500">
                      Sent Date: {fmtDate(a.previous_details?.sent_date)} → {fmtDate(a.amended_details?.sent_date)} · Sent Qty: {fmtQty(a.previous_details?.sent_qty)} → {fmtQty(a.amended_details?.sent_qty)}
                    </div>
                    {Array.isArray(a.amended_details?.sources) && a.amended_details.sources.map((n: any, i: number) => (
                      <div key={i} className="text-[10px] text-gray-500">
                        {n.grn_number}: {fmtQty(a.previous_details?.sources?.[i]?.qty)} → {fmtQty(n.qty)}
                      </div>
                    ))}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {amending && (
            <div>
              <Label>Reason for correction *</Label>
              <textarea value={reason} onChange={e => setReason(e.target.value)} rows={2} maxLength={1000}
                className="w-full border border-gray-200 rounded px-3 py-2 text-xs text-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-400 resize-none" />
            </div>
          )}

          {error && <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2" role="alert">{error}</div>}

          <div className="flex items-center justify-between gap-3">
            <div className="text-[10px] text-gray-400">
              {!data.canAmend && !amending ? data.amendBlockReason : 'Amendment is available only until a return GRN is created against this sending.'}
            </div>
            <div className="flex gap-2">
              {amending ? (
                <>
                  <button type="button" onClick={() => setAmending(false)} disabled={saving}
                    className="px-3 py-1.5 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50 font-medium disabled:opacity-50">Discard</button>
                  <button type="button" onClick={handleSave} disabled={saving}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-medium hover:bg-blue-700 disabled:opacity-50">
                    {saving && <Loader2 size={12} className="animate-spin" />} Save Amendment
                  </button>
                </>
              ) : (
                <>
                  <button type="button" onClick={startAmend} disabled={!data.canAmend}
                    className="px-3 py-1.5 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50 font-medium disabled:opacity-50">Amend Rework Sending</button>
                  <button type="button" onClick={onClose}
                    className="px-3 py-1.5 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50 font-medium">Close</button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </Modal>
  )
}

// ─── Rework History section ───────────────────────────────────────────────────
export function JobOrderReworkSection({ joId }: { joId: string }) {
  const { data, error, mutate } = useSWR(`/api/job-orders/${joId}/rework-sendings`, fetcher)
  const [sendOpen, setSendOpen] = useState(false)
  const [detailId, setDetailId] = useState<string | null>(null)

  const sendings: any[] = data?.sendings ?? []
  const sources: Source[] = data?.sources ?? []
  const setupRequired = Boolean(data?.setupRequired)
  const blockReason: string | null = setupRequired ? data?.message : (data?.blockReason ?? null)
  const first = sendings[0]
  const scrolledRef = useRef(false)

  // Opened from the JO list's Rework (N) indicator: bring Rework History into view once it has rendered.
  React.useEffect(() => {
    if (scrolledRef.current || !data) return
    if (new URLSearchParams(window.location.search).get('section') !== 'rework') return
    scrolledRef.current = true
    document.getElementById('jo-rework-history-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    // Opened from a GRN's "Rework sendings from this receipt": show that sending's existing read-only detail.
    const reworkId = new URLSearchParams(window.location.search).get('rework')
    if (reworkId && (data.sendings ?? []).some((s: any) => s.id === reworkId)) setDetailId(reworkId)
  }, [data])

  return (
    <div id="jo-rework-history-section" className="bg-white border border-gray-200 rounded-lg p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="text-blue-600 font-semibold text-xs uppercase tracking-wide">Rework History</div>
        <button
          type="button"
          onClick={() => setSendOpen(true)}
          disabled={!data || Boolean(blockReason)}
          className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-medium hover:bg-blue-700 disabled:opacity-50"
        >
          Send for Rework
        </button>
      </div>
      {blockReason && <div className="text-[10px] text-gray-500 mb-2">{blockReason}</div>}
      {error && <div className="text-xs text-red-600 mb-2">{error.message}</div>}

      <div className="border border-gray-200 rounded overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-gray-50 text-gray-500">
            <tr>
              <th className="text-left font-medium px-2.5 py-1.5">Rework Reference</th>
              <th className="text-left font-medium px-2.5 py-1.5">Sent Date</th>
              <th className="text-right font-medium px-2.5 py-1.5">Sent Qty</th>
              <th className="text-right font-medium px-2.5 py-1.5">Total Received</th>
              <th className="text-right font-medium px-2.5 py-1.5">Remaining to Receive</th>
              <th className="text-right font-medium px-2.5 py-1.5">Pending QC</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {!data && !error ? (
              <tr><td colSpan={6} className="px-2.5 py-4 text-center text-gray-400">Loading...</td></tr>
            ) : sendings.length === 0 ? (
              <tr><td colSpan={6} className="px-2.5 py-4 text-center text-gray-400">No rework has been sent under this Job Order.</td></tr>
            ) : sendings.map(s => (
              <tr key={s.id}>
                <td className="px-2.5 py-1.5">
                  <button type="button" onClick={() => setDetailId(s.id)} className="text-blue-600 hover:underline font-medium">{s.rework_reference}</button>
                </td>
                <td className="px-2.5 py-1.5 text-gray-700">{fmtDate(s.sent_date)}</td>
                <td className="px-2.5 py-1.5 text-right text-gray-800">{fmtQty(s.sent_qty)} <span className="text-gray-400">{s.uom ?? ''}</span></td>
                <td className="px-2.5 py-1.5 text-right text-gray-800">{fmtQty(s.total_received)}</td>
                <td className="px-2.5 py-1.5 text-right text-gray-800">{fmtQty(s.remaining_to_receive)}</td>
                <td className="px-2.5 py-1.5 text-right text-gray-800">{fmtQty(s.pending_qc)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {first && (
        <div className="text-[10px] text-gray-400 mt-1.5">
          Component: {first.component_code ?? '—'}{first.component_name ? ` — ${first.component_name}` : ''} · UOM: {first.uom ?? '—'}. Quantities are derived from the linked GRN and QC records.
        </div>
      )}

      {sendOpen && (
        <SendForReworkDialog
          joId={joId}
          context={data?.context}
          sources={sources}
          onClose={() => setSendOpen(false)}
          onSent={() => { setSendOpen(false); mutate() }}
        />
      )}
      {detailId && (
        <SendingDetailsDialog joId={joId} reworkId={detailId} onClose={() => setDetailId(null)} onChanged={() => mutate()} />
      )}
    </div>
  )
}
