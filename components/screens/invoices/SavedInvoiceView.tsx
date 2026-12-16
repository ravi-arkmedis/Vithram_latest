'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { ArrowLeft, Banknote, Download, History, Lock, Pencil } from 'lucide-react'
import { InvoiceDocument } from './InvoiceDocument'
import { InvoiceHistoryDialog } from './InvoiceHistoryDialog'
import { EditPaymentDialog, type EditPaymentView } from './EditPaymentDialog'
import { RecordPaymentDialog } from './RecordPaymentDialog'
import { creationModeLabel, formatDate, jsonFetcher, money } from './shared'

type Row = Record<string, any>
export type SavedInvoiceAction = '' | 'download' | 'pay' | 'history'

interface Props {
  invoice: Row
  /** True when an earlier saved version is being viewed instead of the latest one. */
  historic?: boolean
  currentAmendmentNumber?: number
  initialAction?: SavedInvoiceAction
}

/** Read-only view of a created Invoice version. Viewing never generates or changes anything. */
export function SavedInvoiceView({ invoice, historic = false, currentAmendmentNumber, initialAction = '' }: Props) {
  const printRef = useRef<HTMLDivElement>(null)
  const [downloading, setDownloading] = useState(false)
  const [showPayment, setShowPayment] = useState(initialAction === 'pay' && !historic)
  const [showHistory, setShowHistory] = useState(initialAction === 'history')
  const autoDownloaded = useRef(false)
  const currency: string | null = invoice.currency
  const version = Number(invoice.amendment_number ?? 0)

  const { data: paymentData } = useSWR(
    historic ? null : `/api/invoices/${encodeURIComponent(invoice.id)}/payments`,
    jsonFetcher,
    { revalidateOnFocus: false },
  )
  const summary = paymentData?.summary
  const recordedPayments: any[] = paymentData?.payments ?? []
  const [paymentDialog, setPaymentDialog] = useState<{ editId: string; view: EditPaymentView } | null>(null)

  async function download() {
    const node = printRef.current
    if (!node || downloading) return
    setDownloading(true)
    try {
      const { downloadInvoiceTextPdf } = await import('@/lib/invoice-text-pdf')
      const safeNumber = String(invoice.invoice_number ?? 'Invoice').replace(/[^\w.-]+/g, '_')
      await downloadInvoiceTextPdf(invoice, `Invoice-${safeNumber}-A${version}.pdf`)
    } catch (err) {
      console.error('[v0] Failed to generate invoice PDF:', err)
    } finally {
      setDownloading(false)
    }
  }

  useEffect(() => {
    if (initialAction !== 'download') return
    // The flag is set inside the timer so a Strict Mode re-run (which cancels the first timer) still downloads once.
    const t = window.setTimeout(() => {
      if (autoDownloaded.current) return
      autoDownloaded.current = true
      void download()
    }, 400)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialAction])

  const buttonClass =
    'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 text-sm font-medium disabled:opacity-50'

  return (
    <div className="max-w-5xl mx-auto px-6 py-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/dashboard/invoices" className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-800 mb-2">
            <ArrowLeft size={12} /> Back to Invoices
          </Link>
          <h1 className="text-xl font-semibold text-gray-800">
            Invoice {invoice.invoice_number}
            <span className="ml-2 text-sm font-normal text-gray-500">Amendment {version}</span>
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            {creationModeLabel(invoice.creation_mode)} · OC {invoice.oc_number}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={download} disabled={downloading} className={buttonClass}>
            <Download size={14} /> {downloading ? 'Generating PDF...' : 'Download PDF'}
          </button>
          {!historic && (
            <>
              <Link href={`/dashboard/invoices/${invoice.id}?amend=1`} className={buttonClass}>
                <Pencil size={14} /> Amend Invoice
              </Link>
              <button type="button" onClick={() => setShowPayment(true)} className={buttonClass}>
                <Banknote size={14} /> Record Payment
              </button>
            </>
          )}
          <button type="button" onClick={() => setShowHistory(true)} className={buttonClass}>
            <History size={14} /> View History
          </button>
        </div>
      </div>

      {historic && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5">
          <span>
            You are viewing saved Amendment {version}. The latest version is Amendment {currentAmendmentNumber ?? '—'}.
          </span>
          <Link href={`/dashboard/invoices/${invoice.id}`} className="font-medium hover:underline">
            View latest version
          </Link>
        </div>
      )}

      <div className="flex items-center gap-1.5 text-xs text-gray-500">
        <Lock size={12} /> Invoice Number and numbering mode are locked after creation.
        {' '}
        <Link href={`/dashboard/invoices?orderId=${encodeURIComponent(invoice.order_id)}`} className="text-blue-600 hover:underline ml-2">
          View all Invoices for this OC
        </Link>
      </div>

      {!historic && summary && (
        <section aria-label="Payment Details" className="bg-white border border-gray-200 rounded-xl p-4">
          <h2 className="text-sm font-semibold text-gray-800 mb-3">Payment Details</h2>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-sm">
            <div>
              <p className="text-xs text-gray-500">Invoice Amount</p>
              <p className="font-semibold text-gray-800 tabular-nums">{money(summary.grandTotal, currency)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Advance Applied</p>
              <p className="font-semibold text-gray-800 tabular-nums">{money(summary.advanceApplied, currency)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Later Payments Received</p>
              <p className="font-semibold text-gray-800 tabular-nums">{money(summary.paid, currency)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Total Paid</p>
              <p className="font-semibold text-gray-800 tabular-nums">{money(summary.totalPaid, currency)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Outstanding Balance</p>
              <p className="font-semibold text-gray-900 tabular-nums">{money(summary.outstanding, currency)}</p>
            </div>
          </div>

          {(Number(summary.advanceApplied) > 0 || recordedPayments.length > 0) && (
            <ul className="mt-4 divide-y divide-gray-100 border-t border-gray-100 text-sm">
              {Number(summary.advanceApplied) > 0 && (
                <li className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-gray-800">Advance Paid</p>
                    <p className="text-xs text-gray-500">Recorded with the Invoice · receipt date not captured. Fixed for this Invoice.</p>
                  </div>
                  <p className="font-semibold text-gray-800 tabular-nums">{money(summary.advanceApplied, currency)}</p>
                </li>
              )}
              {recordedPayments.map((p) => {
                const shared = p.recordAmount != null && Number(p.recordAmount) !== Number(p.amount)
                return (
                  <li key={p.id} className="py-2.5 flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium text-gray-800">
                        Payment received {formatDate(p.payment_date)}
                        {Number(p.amount) === 0 && (
                          <span className="ml-2 text-[11px] text-amber-800 bg-amber-100 rounded px-1.5 py-0.5">Corrected to zero</span>
                        )}
                      </p>
                      <p className="text-xs text-gray-500">
                        {[p.mode, p.reference, p.notes].filter(Boolean).join(' · ') || 'No mode, reference or comment recorded'}
                      </p>
                      {shared && (
                        <p className="text-xs text-gray-500 mt-0.5">
                          Payment Amount {money(p.recordAmount, currency)} · Applied to this Invoice {money(p.amount, currency)}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <p className="font-semibold text-gray-800 tabular-nums">{money(p.amount, currency)}</p>
                      <button
                        type="button"
                        onClick={() => setPaymentDialog({ editId: p.editId, view: 'edit' })}
                        className="px-2.5 py-1 rounded border border-gray-200 text-gray-600 hover:bg-gray-100 text-xs"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentDialog({ editId: p.editId, view: 'history' })}
                        className="px-2.5 py-1 rounded border border-gray-200 text-gray-600 hover:bg-gray-100 text-xs"
                      >
                        History
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}

      <InvoiceDocument ref={printRef} invoice={invoice} />

      {showPayment && <RecordPaymentDialog invoiceId={invoice.id} currency={currency} onClose={() => setShowPayment(false)} />}
      {paymentDialog && (
        <EditPaymentDialog
          key={`${paymentDialog.editId}-${paymentDialog.view}`}
          invoiceId={invoice.id}
          editId={paymentDialog.editId}
          currency={currency}
          view={paymentDialog.view}
          onClose={() => setPaymentDialog(null)}
        />
      )}
      {showHistory && (
        <InvoiceHistoryDialog
          invoiceId={invoice.id}
          currency={currency}
          viewingVersion={version}
          onClose={() => setShowHistory(false)}
        />
      )}
    </div>
  )
}
