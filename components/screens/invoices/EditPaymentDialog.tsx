'use client'

import { useRef, useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { Loader2, X } from 'lucide-react'
import { formatDate, jsonFetcher, money, newRequestKey } from './shared'

const MODES = ['', 'Bank Transfer', 'Cheque', 'Cash', 'UPI', 'Other']
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

interface Candidate {
  invoiceId: string
  invoiceNumber: string | null
  invoiceDate: string | null
  available: number
  applied: number
}
interface Change {
  id: string
  revision: number
  reason: string
  changedAt: string
  changedBy: string | null
  previous: Record<string, any>
  next: Record<string, any>
}
interface Detail {
  payment: {
    id: string
    kind: 'record' | 'legacy'
    amount: number
    receivedDate: string
    mode: string | null
    reference: string | null
    notes: string | null
    revision: number
  }
  candidates: Candidate[]
  history: Change[]
}

export type EditPaymentView = 'edit' | 'history'

/** Correct one recorded payment (amount, details and its allocation across the OC's Invoices) and see its change history. */
export function EditPaymentDialog({
  invoiceId,
  editId,
  currency,
  view,
  onClose,
}: {
  invoiceId: string
  editId: string
  currency: string | null
  view: EditPaymentView
  onClose: () => void
}) {
  const url = `/api/invoices/${encodeURIComponent(invoiceId)}/payments/${encodeURIComponent(editId)}`
  const { data, error, isLoading, mutate } = useSWR<Detail>(url, jsonFetcher, {
    revalidateOnFocus: false,
    revalidateOnMount: true,
    dedupingInterval: 0,
  })

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={view === 'edit' ? 'Edit Payment' : 'Payment History'}
        className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100">
          <h2 className="text-base font-semibold text-gray-800">{view === 'edit' ? 'Edit Payment' : 'Payment History'}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-600">
            <X size={18} />
          </button>
        </div>
        <div className="p-5">
          {isLoading ? (
            <p className="text-sm text-gray-400 flex items-center gap-2">
              <Loader2 size={14} className="animate-spin" /> Loading payment...
            </p>
          ) : error || !data ? (
            <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
              {(error as Error)?.message || 'Could not load the payment.'}
            </p>
          ) : view === 'edit' ? (
            <>
              <PaymentEditForm
                key={data.payment.revision}
                invoiceId={invoiceId}
                detail={data}
                currency={currency}
                onReload={() => void mutate()}
                onSaved={onClose}
              />
              <ChangeHistory history={data.history} currency={currency} />
            </>
          ) : (
            <ChangeHistory history={data.history} currency={currency} showEmpty />
          )}
        </div>
      </div>
    </div>
  )
}

function propose(amount: number, candidates: Candidate[]): Record<string, string> {
  const out: Record<string, number> = {}
  let left = round2(amount)
  // Keep what each Invoice already receives first, then fill any remaining room oldest Invoice first.
  for (const c of candidates) {
    const take = Math.max(Math.min(c.applied, c.available, left), 0)
    out[c.invoiceId] = take
    left = round2(left - take)
  }
  for (const c of candidates) {
    if (left <= 0) break
    const take = Math.max(Math.min(round2(c.available - out[c.invoiceId]), left), 0)
    out[c.invoiceId] = round2(out[c.invoiceId] + take)
    left = round2(left - take)
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v > 0 ? v.toFixed(2) : '']))
}

function PaymentEditForm({
  invoiceId,
  detail,
  currency,
  onReload,
  onSaved,
}: {
  invoiceId: string
  detail: Detail
  currency: string | null
  onReload: () => void
  onSaved: () => void
}) {
  const { payment, candidates } = detail
  const { mutate: globalMutate } = useSWRConfig()
  const initialAlloc = Object.fromEntries(candidates.map((c) => [c.invoiceId, c.applied > 0 ? c.applied.toFixed(2) : '']))
  const [amount, setAmount] = useState(payment.amount.toFixed(2))
  const [receivedDate, setReceivedDate] = useState(payment.receivedDate ?? '')
  const [mode, setMode] = useState(payment.mode ?? '')
  const [reference, setReference] = useState(payment.reference ?? '')
  const [notes, setNotes] = useState(payment.notes ?? '')
  const [reason, setReason] = useState('')
  const [alloc, setAlloc] = useState<Record<string, string>>(initialAlloc)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState('')
  const lock = useRef(false)
  const requestKey = useRef(newRequestKey())
  const legacy = payment.kind === 'legacy'

  const amountNumber = Number.parseFloat(amount)
  const amountValid = Number.isFinite(amountNumber) && amountNumber >= 0
  const isZero = amountValid && round2(amountNumber) === 0

  const onAmountChange = (value: string) => {
    setAmount(value)
    const n = Number.parseFloat(value)
    if (!Number.isFinite(n) || n < 0) return
    setAlloc(n === 0 ? Object.fromEntries(candidates.map((c) => [c.invoiceId, ''])) : propose(n, candidates))
  }

  const allocatedTotal = round2(
    isZero ? 0 : candidates.reduce((s, c) => s + (Number.parseFloat(alloc[c.invoiceId] ?? '') || 0), 0),
  )

  const fieldClass =
    'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100 disabled:text-gray-500'

  function problem(): string {
    if (!amountValid) return 'Payment Amount cannot be negative.'
    if (!receivedDate) return 'Payment Received Date is required.'
    if (!reason.trim()) return 'Enter a Reason for Change before saving.'
    if (!isZero) {
      for (const c of candidates) {
        const v = Number.parseFloat(alloc[c.invoiceId] ?? '')
        if (Number.isFinite(v) && v < 0) return 'An allocation cannot be negative.'
        if (Number.isFinite(v) && round2(v) > c.available) {
          return `Invoice ${c.invoiceNumber ?? ''} can take at most ${money(c.available, currency)} from this payment.`
        }
      }
      if (allocatedTotal !== round2(amountNumber)) {
        return `The allocated total (${money(allocatedTotal, currency)}) must equal the Payment Amount (${money(amountNumber, currency)}).`
      }
    }
    const unchanged =
      round2(amountNumber) === payment.amount &&
      receivedDate === (payment.receivedDate ?? '') &&
      mode === (payment.mode ?? '') &&
      reference === (payment.reference ?? '') &&
      notes === (payment.notes ?? '') &&
      candidates.every((c) => round2(Number.parseFloat(alloc[c.invoiceId] ?? '') || 0) === c.applied)
    if (unchanged) return 'Nothing has changed. Edit a value before saving.'
    return ''
  }

  async function save() {
    if (lock.current) return
    setFormError('')
    const p = problem()
    if (p) return setFormError(p)
    lock.current = true
    setBusy(true)
    try {
      const res = await fetch(`/api/invoices/${encodeURIComponent(invoiceId)}/payments/${encodeURIComponent(payment.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: round2(amountNumber),
          receivedDate,
          mode,
          reference,
          notes,
          reason,
          expectedRevision: payment.revision,
          requestKey: requestKey.current,
          allocations: candidates.map((c) => ({
            invoiceId: c.invoiceId,
            amount: isZero ? 0 : round2(Number.parseFloat(alloc[c.invoiceId] ?? '') || 0),
          })),
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        if (res.status === 409) onReload()
        setFormError(json.error || 'Could not save the correction.')
        return
      }
      await globalMutate((key) => typeof key === 'string' && key.startsWith('/api/invoices'))
      onSaved()
    } catch {
      setFormError('Could not reach the server. Please try again.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-500">
        This corrects the recorded payment only. It does not amend any Invoice, change a saved Invoice version or PDF, or change OC quantities.
        {payment.amount > 0 ? '' : ' This payment is currently recorded at zero.'}
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="edit-pay-amount" className="block text-xs font-medium text-gray-600 mb-1">
            Payment Amount ({currency || 'INR'}) <span className="text-red-500">*</span>
          </label>
          <input
            id="edit-pay-amount"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={amount}
            onChange={(e) => onAmountChange(e.target.value)}
            className={fieldClass}
          />
        </div>
        <div>
          <label htmlFor="edit-pay-date" className="block text-xs font-medium text-gray-600 mb-1">
            Payment Received Date <span className="text-red-500">*</span>
          </label>
          <input id="edit-pay-date" type="date" value={receivedDate} onChange={(e) => setReceivedDate(e.target.value)} className={fieldClass} />
        </div>
        <div>
          <label htmlFor="edit-pay-mode" className="block text-xs font-medium text-gray-600 mb-1">Payment Mode</label>
          <select id="edit-pay-mode" value={mode} onChange={(e) => setMode(e.target.value)} className={fieldClass}>
            {Array.from(new Set([...MODES, mode])).map((m) => (
              <option key={m} value={m}>{m || 'Not specified'}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="edit-pay-ref" className="block text-xs font-medium text-gray-600 mb-1">Reference</label>
          <input id="edit-pay-ref" value={reference} maxLength={120} onChange={(e) => setReference(e.target.value)} className={fieldClass} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="edit-pay-notes" className="block text-xs font-medium text-gray-600 mb-1">Comment</label>
          <input id="edit-pay-notes" value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} className={fieldClass} />
        </div>
      </div>

      {isZero && (
        <p role="status" className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          A zero amount sets every allocation to zero and keeps this payment on record. It corrects a wrongly recorded payment; it is not a refund.
        </p>
      )}

      <div>
        <h3 className="text-sm font-semibold text-gray-800 mb-1">Allocation across this OC&apos;s Invoices</h3>
        <p className="text-xs text-gray-500 mb-2">
          Available balance ignores this payment&apos;s own current allocation, so it can be moved between Invoices.
          {legacy ? ' This payment was recorded against a single Invoice.' : ''}
        </p>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-gray-500 uppercase tracking-wide bg-gray-50">
              <th className="text-left px-3 py-2">Invoice</th>
              <th className="text-right px-3 py-2">Available</th>
              <th className="text-right px-3 py-2">Amount Applied</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {candidates.map((c) => (
              <tr key={c.invoiceId}>
                <td className="px-3 py-2 text-gray-800">
                  {c.invoiceNumber ?? '—'}
                  <span className="ml-2 text-xs text-gray-400">{formatDate(c.invoiceDate)}</span>
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-gray-600">{money(c.available, currency)}</td>
                <td className="px-3 py-2 text-right">
                  <input
                    aria-label={`Amount applied to Invoice ${c.invoiceNumber ?? ''}`}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    disabled={isZero || legacy}
                    value={isZero ? '' : (alloc[c.invoiceId] ?? '')}
                    placeholder="0.00"
                    onChange={(e) => setAlloc((a) => ({ ...a, [c.invoiceId]: e.target.value }))}
                    className={`${fieldClass} max-w-[9rem] ml-auto text-right tabular-nums`}
                  />
                </td>
              </tr>
            ))}
            <tr className="bg-gray-50/60">
              <td className="px-3 py-2 text-xs font-medium text-gray-600">Allocated total</td>
              <td />
              <td className="px-3 py-2 text-right text-sm font-semibold tabular-nums text-gray-800">{money(allocatedTotal, currency)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div>
        <label htmlFor="edit-pay-reason" className="block text-xs font-medium text-gray-600 mb-1">
          Reason for Change <span className="text-red-500">*</span>
        </label>
        <textarea
          id="edit-pay-reason"
          value={reason}
          maxLength={500}
          rows={2}
          onChange={(e) => setReason(e.target.value)}
          className={fieldClass}
        />
      </div>

      {formError && (
        <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {formError}
        </p>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={save}
          disabled={busy}
          className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
        >
          {busy ? 'Saving...' : 'Save Correction'}
        </button>
      </div>
    </div>
  )
}

function describeChange(c: Change, currency: string | null): string[] {
  const lines: string[] = []
  const p = c.previous
  const n = c.next
  if (Number(p.amount) !== Number(n.amount)) lines.push(`Amount: ${money(p.amount, currency)} → ${money(n.amount, currency)}`)
  if ((p.receivedDate ?? '') !== (n.receivedDate ?? '')) lines.push(`Received Date: ${formatDate(p.receivedDate)} → ${formatDate(n.receivedDate)}`)
  if ((p.mode ?? '') !== (n.mode ?? '')) lines.push(`Mode: ${p.mode || '—'} → ${n.mode || '—'}`)
  if ((p.reference ?? '') !== (n.reference ?? '')) lines.push(`Reference: ${p.reference || '—'} → ${n.reference || '—'}`)
  if ((p.notes ?? '') !== (n.notes ?? '')) lines.push(`Comment: ${p.notes || '—'} → ${n.notes || '—'}`)
  const before = new Map<string, { invoiceNumber: string | null; amount: number }>(
    (p.allocations ?? []).map((a: any) => [a.invoiceId, { invoiceNumber: a.invoiceNumber, amount: Number(a.amount) }]),
  )
  const after = new Map<string, { invoiceNumber: string | null; amount: number }>(
    (n.allocations ?? []).map((a: any) => [a.invoiceId, { invoiceNumber: a.invoiceNumber, amount: Number(a.amount) }]),
  )
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const was = before.get(id)?.amount ?? 0
    const now = after.get(id)?.amount ?? 0
    if (was !== now) {
      const label = after.get(id)?.invoiceNumber ?? before.get(id)?.invoiceNumber ?? 'Invoice'
      lines.push(`Applied to ${label}: ${money(was, currency)} → ${money(now, currency)}`)
    }
  }
  return lines
}

function ChangeHistory({ history, currency, showEmpty = false }: { history: Change[]; currency: string | null; showEmpty?: boolean }) {
  if (history.length === 0) {
    return showEmpty ? <p className="text-sm text-gray-500">This payment has not been corrected.</p> : null
  }
  return (
    <section aria-label="Payment change history" className="mt-6 border-t border-gray-100 pt-4">
      <h3 className="text-sm font-semibold text-gray-800 mb-2">Change History</h3>
      <ol className="space-y-3">
        {history.map((c) => (
          <li key={c.id} className="text-xs text-gray-600 border border-gray-100 rounded-lg px-3 py-2">
            <p className="font-medium text-gray-800">
              Correction {c.revision} · {new Date(c.changedAt).toLocaleString('en-GB')}
              {c.changedBy ? ` · ${c.changedBy}` : ''}
            </p>
            <p className="mt-0.5">Reason: {c.reason}</p>
            <ul className="mt-1 list-disc pl-4 space-y-0.5">
              {describeChange(c, currency).map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  )
}
