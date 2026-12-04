'use client'

import { useMemo, useRef, useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { X } from 'lucide-react'
import { formatDate, jsonFetcher, money, newRequestKey, todayIso } from './shared'

const MODES = ['', 'Bank Transfer', 'Cheque', 'Cash', 'UPI', 'Other']
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

interface EligibleInvoice {
  id: string
  invoiceNumber: string | null
  invoiceDate: string | null
  outstanding: number
}

/** Oldest Invoice first: fill each outstanding balance in turn until the payment is used up. */
function proposeAllocation(amount: number, eligible: EligibleInvoice[]): Record<string, string> {
  let left = Number.isFinite(amount) && amount > 0 ? round2(amount) : 0
  const out: Record<string, string> = {}
  for (const inv of eligible) {
    const applied = Math.min(left, inv.outstanding)
    out[inv.id] = applied > 0 ? applied.toFixed(2) : ''
    left = round2(left - applied)
  }
  return out
}

export function RecordPaymentDialog({
  invoiceId,
  currency,
  onClose,
}: {
  invoiceId: string
  currency: string | null
  onClose: () => void
}) {
  const url = `/api/invoices/${encodeURIComponent(invoiceId)}/payments`
  const { data, mutate } = useSWR(url, jsonFetcher, { revalidateOnFocus: false })
  const { mutate: globalMutate } = useSWRConfig()
  const summary = data?.summary
  const payments: any[] = data?.payments ?? []
  const eligible: EligibleInvoice[] = useMemo(() => data?.eligible ?? [], [data?.eligible])

  const [amount, setAmount] = useState('')
  const [receivedDate, setReceivedDate] = useState(todayIso())
  const [mode, setMode] = useState('')
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const [alloc, setAlloc] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const requestKey = useRef(newRequestKey())

  const combinedOutstanding = round2(eligible.reduce((s, i) => s + i.outstanding, 0))
  const amountNum = Number.parseFloat(amount)
  const allocatedTotal = round2(eligible.reduce((s, i) => s + (Number.parseFloat(alloc[i.id] ?? '') || 0), 0))

const getToday = () => {
  const d = new Date();
  const offset = d.getTimezoneOffset();
  const local = new Date(d.getTime() - offset * 60 * 1000);
  return local.toISOString().split("T")[0];
};

const today = getToday();

  function changeAmount(value: string) {
    setAmount(value)
    setNotice('')
    setAlloc(proposeAllocation(Number.parseFloat(value), eligible))
  }

  async function reloadBalances(message: string) {
    const fresh = await mutate()
    const list: EligibleInvoice[] = fresh?.eligible ?? []
    setAlloc(proposeAllocation(Number.parseFloat(amount), list))
    requestKey.current = newRequestKey()
    setNotice(message)
  }

  function validate(): string {
    if (!Number.isFinite(amountNum) || amountNum <= 0) return 'Enter a Payment Amount greater than zero.'
    if (!receivedDate) return 'Payment Received Date is required.'
    if (round2(amountNum) > combinedOutstanding) {
      return `The Payment Amount (${money(round2(amountNum), currency)}) is more than the combined outstanding balance of the created Invoices for this OC (${money(combinedOutstanding, currency)}). Unused credits and advance payments against goods not yet invoiced are not recorded here.`
    }
    for (const inv of eligible) {
      const v = Number.parseFloat(alloc[inv.id] ?? '')
      if (alloc[inv.id] && !Number.isFinite(v)) return `Amount Applied for Invoice ${inv.invoiceNumber ?? ''} is not a number.`
      if ((v || 0) < 0) return `Amount Applied for Invoice ${inv.invoiceNumber ?? ''} cannot be negative.`
      if (round2(v || 0) > inv.outstanding) {
        return `Amount Applied for Invoice ${inv.invoiceNumber ?? ''} is above its outstanding balance (${money(inv.outstanding, currency)}).`
      }
    }
    if (allocatedTotal !== round2(amountNum)) {
      return `The allocated total (${money(allocatedTotal, currency)}) must equal the Payment Amount (${money(round2(amountNum), currency)}).`
    }
    return ''
  }

  async function submit() {
    if (lock.current) return
    setError('')
    setNotice('')
    const problem = validate()
    if (problem) return setError(problem)
    lock.current = true
    setBusy(true)
    try {
      const allocations = eligible
        .map((i) => ({ invoiceId: i.id, amount: round2(Number.parseFloat(alloc[i.id] ?? '') || 0) }))
        .filter((a) => a.amount > 0)
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: round2(amountNum),
          receivedDate,
          mode,
          reference,
          comment: notes,
          allocations,
          requestKey: requestKey.current,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(json.error || 'Could not record the payment.')
        if (json.code === 'balance_changed' || json.code === 'exceeds_outstanding') {
          await reloadBalances('Balances changed while you were entering this payment. The allocation below has been re-proposed. Review it before saving.')
        }
        return
      }
      requestKey.current = newRequestKey()
      setAmount('')
      setReference('')
      setNotes('')
      setAlloc({})
      setNotice('Payment recorded.')
      await mutate()
      await globalMutate((key) => typeof key === 'string' && key.startsWith('/api/invoices'))
    } catch {
      setError('Could not reach the server. Please try again.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  const fieldClass =
    'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div role="dialog" aria-modal="true" aria-label="Record Payment" className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100">
          <h2 className="text-base font-semibold text-gray-800">Record Payment</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-600">
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="pay-amount" className="block text-xs font-medium text-gray-600 mb-1">
                Payment Amount <span className="text-red-500">*</span>
              </label>
              <input
                id="pay-amount"
                type="number"
                min={0}
                step="0.01"
                value={amount}
                onChange={(e) => changeAmount(e.target.value)}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="pay-date" className="block text-xs font-medium text-gray-600 mb-1">
                Payment Received Date <span className="text-red-500">*</span>
              </label>
              <input max={today} id="pay-date" type="date" value={receivedDate} onChange={(e) => setReceivedDate(e.target.value)} className={fieldClass} />
            </div>
            <div>
              <label htmlFor="pay-mode" className="block text-xs font-medium text-gray-600 mb-1">Payment Mode</label>
              <select id="pay-mode" value={mode} onChange={(e) => setMode(e.target.value)} className={fieldClass}>
                {MODES.map((m) => (
                  <option key={m} value={m}>{m || 'Not specified'}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pay-ref" className="block text-xs font-medium text-gray-600 mb-1">Reference Number</label>
              <input id="pay-ref" value={reference} maxLength={120} onChange={(e) => setReference(e.target.value)} className={fieldClass} placeholder="UTR / cheque no." />
            </div>
            <div className="col-span-2">
              <label htmlFor="pay-notes" className="block text-xs font-medium text-gray-600 mb-1">Comment</label>
              <input id="pay-notes" value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} className={fieldClass} />
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-gray-600 mb-1">Allocation to unpaid Invoices of this OC</p>
            {!data ? (
              <p className="text-sm text-gray-400">Loading Invoices...</p>
            ) : eligible.length === 0 ? (
              <p className="text-sm text-gray-500 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2">
                No created Invoice of this OC has an outstanding balance.
              </p>
            ) : (
              <div className="border border-gray-200 rounded-lg overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-xs text-gray-500 uppercase tracking-wide bg-gray-50">
                      <th className="text-left px-3 py-2 font-semibold">Invoice Number</th>
                      <th className="text-left px-3 py-2 font-semibold">Invoice Date</th>
                      <th className="text-right px-3 py-2 font-semibold">Outstanding</th>
                      <th className="text-right px-3 py-2 font-semibold">Amount Applied</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {eligible.map((inv) => (
                      <tr key={inv.id} className={inv.id === invoiceId ? 'bg-blue-50/40' : ''}>
                        <td className="px-3 py-2 text-gray-800">
                          {inv.invoiceNumber ?? '—'}
                          {inv.id === invoiceId && <span className="ml-1.5 text-[11px] text-blue-600">this Invoice</span>}
                        </td>
                        <td className="px-3 py-2 text-gray-600">{inv.invoiceDate ? formatDate(inv.invoiceDate) : '—'}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{money(inv.outstanding, currency)}</td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min={0}
                            max={inv.outstanding}
                            step="0.01"
                            aria-label={`Amount applied to Invoice ${inv.invoiceNumber ?? ''}`}
                            value={alloc[inv.id] ?? ''}
                            onChange={(e) => {
                              setNotice('')
                              setAlloc((a) => ({ ...a, [inv.id]: e.target.value }))
                            }}
                            className="w-28 border border-gray-300 rounded-lg px-2 py-1.5 text-sm text-right tabular-nums text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-gray-50 text-sm font-semibold text-gray-800">
                      <td className="px-3 py-2" colSpan={2}>Total</td>
                      <td className="px-3 py-2 text-right tabular-nums">{money(combinedOutstanding, currency)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{money(allocatedTotal, currency)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
            <p className="text-[11px] text-gray-400 mt-1">
              Proposed oldest Invoice first, by Invoice Date. You can adjust the amounts. The total must equal the Payment Amount.
            </p>
          </div>

          {notice && <p role="status" className="text-sm text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2">{notice}</p>}
          {error && <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

          {summary && (
            <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm bg-gray-50 border border-gray-200 rounded-lg p-3">
              <dt className="text-gray-500">Invoice Amount</dt>
              <dd className="text-right tabular-nums text-gray-800">{money(summary.grandTotal, currency)}</dd>
              <dt className="text-gray-500">Total Paid</dt>
              <dd className="text-right tabular-nums text-gray-800">{money(summary.totalPaid, currency)}</dd>
              <dt className="font-semibold text-gray-800">Outstanding Balance</dt>
              <dd className="text-right tabular-nums font-semibold text-gray-900">{money(summary.outstanding, currency)}</dd>
            </dl>
          )}

          {payments.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-gray-600 mb-1">Payment history</p>
              <ul className="divide-y divide-gray-100 border border-gray-200 rounded-lg text-sm">
                {payments.map((p) => (
                  <li key={p.id} className="px-3 py-2">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-gray-600">
                        Received {formatDate(p.payment_date)}
                        {p.mode ? ` · ${p.mode}` : ''}
                        {p.reference ? ` · ${p.reference}` : ''}
                      </span>
                      <span className="tabular-nums font-medium text-gray-800">{money(p.amount, currency)}</span>
                    </div>
                    {p.recordAmount != null && p.allocations?.length > 1 && (
                      <p className="text-xs text-gray-500 mt-0.5">
                        Part of one {money(p.recordAmount, currency)} payment, allocated:{' '}
                        {p.allocations.map((a: any) => `${a.invoiceNumber ?? '—'} ${money(a.amount, currency)}`).join(', ')}
                      </p>
                    )}
                    {p.notes && <p className="text-xs text-gray-500 mt-0.5">{p.notes}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-3 px-5 py-3 border-t border-gray-100">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-gray-600 hover:bg-gray-100">
            Close
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={busy || !data || eligible.length === 0}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-50"
          >
            {busy ? 'Recording...' : 'Record Payment'}
          </button>
        </div>
      </div>
    </div>
  )
}
