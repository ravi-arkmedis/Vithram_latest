'use client'

import React from 'react'
import useSWR from 'swr'
import { Search, X, Receipt } from 'lucide-react'

type Followup = {
  id: string
  wo_number: string | null
  jo_number: string | null
  jo_date: string | null
  vendor_name: string | null
  grn_number: string | null
  grn_invoice_number: string | null
  component_code: string | null
  component_name: string | null
  item_code: string | null
  item_name: string | null
  rejected_qty: number | string
  uom: string | null
  qc_rejection_reason: string | null
  qc_rejection_date: string | null
  status: 'Debit Note Required' | 'Debit Note Sent'
  accounts_remarks: string | null
  sent_date: string | null
  sent_by_name: string | null
  sent_recorded_at: string | null
  created_at: string
}

type FollowupEvent = {
  id: string
  event_type: 'Marked Sent' | 'Sent Details Corrected'
  previous_sent_date: string | null
  new_sent_date: string | null
  previous_remarks: string | null
  new_remarks: string | null
  reason: string | null
  user_name: string | null
  created_at: string
}

type ListResponse = { rows: Followup[]; setupMissing: boolean; error: string | null }
type DetailResponse = { entry: Followup; events: FollowupEvent[]; actionsSetupMissing: boolean; error?: string }

const REQUIRED = 'Debit Note Required'
const SENT = 'Debit Note Sent'

const fetcher = async (url: string) => {
  const res = await fetch(url, { cache: 'no-store' })
  const json = await res.json().catch(() => ({}))
  if (!res.ok && !json?.rows) throw new Error(json?.error || `Request failed (${res.status})`)
  return json
}

function todayIst(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

function fmtDate(v: string | null | undefined): string {
  if (!v) return '-'
  const d = new Date(`${v.slice(0, 10)}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return v
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

function fmtDateTime(v: string | null | undefined): string {
  if (!v) return '-'
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return v
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })
}

const qtyText = (q: number | string, uom: string | null) => `${Number(q)} ${uom ?? ''}`.trim()

function StatusBadge({ status }: { status: string }) {
  const sent = status === SENT
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
        sent ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
      }`}
    >
      {status}
    </span>
  )
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-0.5 break-words text-sm text-slate-900">{value || '-'}</dd>
    </div>
  )
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          <button type="button" onClick={onClose} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export default function AccountsDebitNotesScreen() {
  const [search, setSearch] = React.useState('')
  const [filter, setFilter] = React.useState<'All' | 'Required' | 'Sent'>('All')
  const [selectedId, setSelectedId] = React.useState<string | null>(null)

  const { data: list, error: listError, isLoading, mutate: mutateList } = useSWR<ListResponse>(
    '/api/accounts/debit-note-followups',
    fetcher,
  )
  const { data: detail, mutate: mutateDetail } = useSWR<DetailResponse>(
    selectedId ? `/api/accounts/debit-note-followups/${selectedId}` : null,
    fetcher,
  )

  const rows = React.useMemo(() => {
    const q = search.trim().toLowerCase()
    return (list?.rows ?? [])
      .filter(r => (filter === 'All' ? true : filter === 'Required' ? r.status === REQUIRED : r.status === SENT))
      .filter(
        r =>
          !q ||
          [r.vendor_name, r.jo_number, r.grn_invoice_number].some(v => (v ?? '').toLowerCase().includes(q)),
      )
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === REQUIRED ? -1 : 1
        return b.created_at.localeCompare(a.created_at)
      })
  }, [list, search, filter])

  const entry = detail?.entry && detail.entry.id === selectedId ? detail.entry : null
  const events = detail?.events ?? []

  const [remarks, setRemarks] = React.useState('')
  const [remarksEntryId, setRemarksEntryId] = React.useState<string | null>(null)
  React.useEffect(() => {
    if (entry && entry.id !== remarksEntryId) {
      setRemarks(entry.accounts_remarks ?? '')
      setRemarksEntryId(entry.id)
    }
  }, [entry, remarksEntryId])

  const [busy, setBusy] = React.useState(false)
  const [message, setMessage] = React.useState<{ type: 'ok' | 'error'; text: string } | null>(null)
  const [sendOpen, setSendOpen] = React.useState(false)
  const [correctOpen, setCorrectOpen] = React.useState(false)
  const [sentDate, setSentDate] = React.useState('')
  const [correctRemarks, setCorrectRemarks] = React.useState('')
  const [reason, setReason] = React.useState('')
  const [modalError, setModalError] = React.useState<string | null>(null)

  const selectRow = (id: string) => {
    setSelectedId(id)
    setRemarksEntryId(null)
    setMessage(null)
  }

  async function post(body: Record<string, unknown>): Promise<{ ok: boolean; error?: string }> {
    if (!selectedId) return { ok: false, error: 'No entry selected.' }
    setBusy(true)
    try {
      const res = await fetch(`/api/accounts/debit-note-followups/${selectedId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) return { ok: false, error: json?.error || `Request failed (${res.status})` }
      await Promise.all([mutateDetail(), mutateList()])
      return { ok: true }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'Request failed.' }
    } finally {
      setBusy(false)
    }
  }

  async function saveRemarks() {
    const result = await post({ action: 'save_remarks', remarks })
    setMessage(result.ok ? { type: 'ok', text: 'Remarks saved. The entry is still Debit Note Required.' } : { type: 'error', text: result.error ?? 'Could not save remarks.' })
  }

  function openSend() {
    setSentDate(todayIst())
    setModalError(null)
    setSendOpen(true)
  }

  async function confirmSend() {
    if (busy) return
    setModalError(null)
    const result = await post({ action: 'mark_sent', sent_date: sentDate })
    if (!result.ok) return setModalError(result.error ?? 'Could not mark as sent.')
    setSendOpen(false)
    setMessage({ type: 'ok', text: 'Marked Debit Note Sent.' })
  }

  function openCorrect() {
    if (!entry) return
    setSentDate(entry.sent_date ?? todayIst())
    setCorrectRemarks(entry.accounts_remarks ?? '')
    setReason('')
    setModalError(null)
    setCorrectOpen(true)
  }

  async function confirmCorrect() {
    if (busy) return
    setModalError(null)
    if (!reason.trim()) return setModalError('Enter the Reason for the correction.')
    const result = await post({ action: 'correct_sent', sent_date: sentDate, remarks: correctRemarks, reason })
    if (!result.ok) return setModalError(result.error ?? 'Could not save the correction.')
    setCorrectOpen(false)
    setMessage({ type: 'ok', text: 'Sent details corrected. The entry is still Debit Note Sent.' })
  }

  const maxDate = todayIst()

  return (
    <div className="flex h-full flex-col gap-4 p-4 sm:p-6">
      <header className="flex items-start gap-3">
        <div className="rounded-lg bg-slate-900 p-2 text-white">
          <Receipt className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Debit Notes</h1>
          <p className="text-sm text-slate-600">
            Follow-up of Job Order QC non-reusable rejections. This screen only tracks status and remarks; it does not create or send the debit-note document.
          </p>
        </div>
      </header>

      {list?.setupMissing && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{list.error}</div>
      )}
      {listError && !list && (
        <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800">{(listError as Error).message}</div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <section className="flex min-h-0 flex-col rounded-lg border border-slate-200 bg-white" aria-label="Debit note follow-up list">
          <div className="space-y-3 border-b border-slate-200 p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search Vendor, JO Number or GRN Invoice Number"
                className="w-full rounded-md border border-slate-300 py-2 pl-8 pr-3 text-sm outline-none focus:border-slate-500"
              />
            </div>
            <div className="flex gap-1" role="tablist" aria-label="Status filter">
              {(['All', 'Required', 'Sent'] as const).map(f => (
                <button
                  key={f}
                  type="button"
                  role="tab"
                  aria-selected={filter === f}
                  onClick={() => setFilter(f)}
                  className={`rounded-md px-3 py-1 text-xs font-medium ${
                    filter === f ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
          <ul className="max-h-[60vh] min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto lg:max-h-none">
            {isLoading && <li className="p-4 text-sm text-slate-500">Loading...</li>}
            {!isLoading && rows.length === 0 && (
              <li className="p-4 text-sm text-slate-500">No debit note follow-up entries found.</li>
            )}
            {rows.map(r => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => selectRow(r.id)}
                  className={`w-full space-y-1 p-3 text-left hover:bg-slate-50 ${selectedId === r.id ? 'bg-slate-100' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-slate-900">{r.vendor_name || '-'}</span>
                    <StatusBadge status={r.status} />
                  </div>
                  <div className="text-xs text-slate-600">
                    JO {r.jo_number || '-'} &middot; {[r.component_code, r.component_name].filter(Boolean).join(' - ') || '-'}
                  </div>
                  <div className="text-xs font-medium text-slate-800">Rejected Qty: {qtyText(r.rejected_qty, r.uom)}</div>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="min-h-0 rounded-lg border border-slate-200 bg-white p-4" aria-label="Selected entry">
          {!selectedId && <p className="text-sm text-slate-500">Select an entry from the list to view its details.</p>}
          {selectedId && !entry && <p className="text-sm text-slate-500">Loading...</p>}
          {entry && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900">
                  JO {entry.jo_number || '-'} &middot; {entry.vendor_name || '-'}
                </h2>
                <StatusBadge status={entry.status} />
              </div>

              {message && (
                <div
                  className={`rounded-md border p-3 text-sm ${
                    message.type === 'ok' ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-red-300 bg-red-50 text-red-800'
                  }`}
                  role="status"
                >
                  {message.text}
                </div>
              )}
              {detail?.actionsSetupMissing && (
                <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                  Run scripts/194_accounts_debit_note_followup_actions.sql in Supabase to enable Save Remarks, Mark Debit Note Sent and Correct Sent Details.
                </div>
              )}

              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="WO Number" value={entry.wo_number} />
                <Field label="JO Number" value={entry.jo_number} />
                <Field label="JO Date" value={fmtDate(entry.jo_date)} />
                <Field label="Vendor" value={entry.vendor_name} />
                <Field label="GRN Number" value={entry.grn_number} />
                <Field label="GRN Invoice Number" value={entry.grn_invoice_number} />
                <Field label="Component" value={[entry.component_code, entry.component_name].filter(Boolean).join(' - ')} />
                <Field label="Item" value={[entry.item_code, entry.item_name].filter(Boolean).join(' - ')} />
                <Field label="Rejected Qty" value={qtyText(entry.rejected_qty, entry.uom)} />
                <Field label="QC Rejection Date" value={fmtDate(entry.qc_rejection_date)} />
                <div className="sm:col-span-2 lg:col-span-2">
                  <Field label="QC Rejection Reason" value={entry.qc_rejection_reason} />
                </div>
              </dl>
              <p className="text-xs text-slate-500">
                The GRN Invoice Number is source information only. It is not a debit note number and need not match the document Accounts sends.
              </p>

              {entry.status === REQUIRED ? (
                <div className="space-y-3 border-t border-slate-200 pt-4">
                  <label htmlFor="debit-remarks" className="block text-sm font-medium text-slate-800">
                    Debit Remarks
                  </label>
                  <textarea
                    id="debit-remarks"
                    rows={4}
                    value={remarks}
                    onChange={e => setRemarks(e.target.value)}
                    className="w-full rounded-md border border-slate-300 p-2 text-sm outline-none focus:border-slate-500"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={saveRemarks}
                      className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                    >
                      Save Remarks
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={openSend}
                      className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      Mark Debit Note Sent
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4 border-t border-slate-200 pt-4">
                  <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <Field label="Sent Date" value={fmtDate(entry.sent_date)} />
                    <Field label="Recorded By" value={entry.sent_by_name} />
                    <Field label="Recorded At" value={fmtDateTime(entry.sent_recorded_at)} />
                  </dl>
                  <Field label="Debit Remarks" value={<span className="whitespace-pre-wrap">{entry.accounts_remarks}</span>} />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={openCorrect}
                    className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Correct Sent Details
                  </button>
                </div>
              )}

              {events.length > 0 && (
                <div className="space-y-2 border-t border-slate-200 pt-4">
                  <h3 className="text-sm font-semibold text-slate-900">History</h3>
                  <ul className="space-y-2">
                    {events.map(ev => (
                      <li key={ev.id} className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium">{ev.event_type}</span>
                          <span className="text-xs text-slate-500">
                            {ev.user_name || '-'} &middot; {fmtDateTime(ev.created_at)}
                          </span>
                        </div>
                        {ev.event_type === 'Marked Sent' ? (
                          <div className="mt-1 text-xs text-slate-700">Sent Date: {fmtDate(ev.new_sent_date)}</div>
                        ) : (
                          <div className="mt-1 space-y-0.5 text-xs text-slate-700">
                            <div>
                              Sent Date: {fmtDate(ev.previous_sent_date)} to {fmtDate(ev.new_sent_date)}
                            </div>
                            <div className="whitespace-pre-wrap">
                              Debit Remarks: {ev.previous_remarks || '-'} to {ev.new_remarks || '-'}
                            </div>
                            <div>Reason: {ev.reason || '-'}</div>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {sendOpen && entry && (
        <Modal title="Mark Debit Note Sent" onClose={() => setSendOpen(false)}>
          <div className="space-y-3">
            <p className="text-sm text-slate-600">
              Confirm that Accounts has actually sent the debit note to the vendor. Enter the actual sending date.
            </p>
            <div>
              <label htmlFor="sent-date" className="mb-1 block text-sm font-medium text-slate-800">
                Sent Date
              </label>
              <input
                id="sent-date"
                type="date"
                value={sentDate}
                min={entry.qc_rejection_date ?? undefined}
                max={maxDate}
                onChange={e => setSentDate(e.target.value)}
                className="w-full rounded-md border border-slate-300 p-2 text-sm"
              />
              <p className="mt-1 text-xs text-slate-500">
                {entry.qc_rejection_date
                  ? `From the saved QC rejection date (${fmtDate(entry.qc_rejection_date)}) through today (IST).`
                  : 'QC rejection date unavailable — verify the saved QC audit before sending.'}
              </p>
            </div>
            {modalError && <p className="text-sm text-red-700">{modalError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSendOpen(false)} className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-800 hover:bg-slate-50">
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || !sentDate}
                onClick={confirmSend}
                className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {busy ? 'Saving...' : 'Confirm Sent'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {correctOpen && entry && (
        <Modal title="Correct Sent Details" onClose={() => setCorrectOpen(false)}>
          <div className="space-y-3">
            <div>
              <label htmlFor="correct-date" className="mb-1 block text-sm font-medium text-slate-800">
                Sent Date
              </label>
              <input
                id="correct-date"
                type="date"
                value={sentDate}
                min={entry.qc_rejection_date ?? undefined}
                max={maxDate}
                onChange={e => setSentDate(e.target.value)}
                className="w-full rounded-md border border-slate-300 p-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="correct-remarks" className="mb-1 block text-sm font-medium text-slate-800">
                Debit Remarks
              </label>
              <textarea
                id="correct-remarks"
                rows={3}
                value={correctRemarks}
                onChange={e => setCorrectRemarks(e.target.value)}
                className="w-full rounded-md border border-slate-300 p-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="correct-reason" className="mb-1 block text-sm font-medium text-slate-800">
                Reason for correction (required)
              </label>
              <textarea
                id="correct-reason"
                rows={2}
                value={reason}
                onChange={e => setReason(e.target.value)}
                className="w-full rounded-md border border-slate-300 p-2 text-sm"
              />
            </div>
            {modalError && <p className="text-sm text-red-700">{modalError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCorrectOpen(false)} className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-800 hover:bg-slate-50">
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || !sentDate}
                onClick={confirmCorrect}
                className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {busy ? 'Saving...' : 'Save Correction'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
