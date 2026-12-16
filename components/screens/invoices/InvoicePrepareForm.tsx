'use client'

import { Fragment, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import useSWR from 'swr'
import { AlertTriangle, ArrowLeft, Loader2 } from 'lucide-react'
import {
  INVOICE_NUMBER_MAX_LENGTH,
  amountPayable,
  checkAdvancePaid,
  computeInvoice,
  defaultInvoiceDetails,
  defaultInvoicePricing,
  isPumpLine,
  readStoredInvoiceDetails,
  resolveTaxType,
  roundQty,
  savedInvoicePricing,
  validateInvoiceDetails,
  validateInvoiceLines,
  validateInvoicePricing,
  validateSerialNumbers,
  type InvoiceCreationMode,
  type InvoiceDetails,
  type InvoiceLineInput,
  type InvoiceNumberingMode,
  type InvoicePricing,
  type LineAvailability,
} from '@/lib/invoice-calc'
import { OC_ROUND_OFF_LABELS, OC_ROUND_OFF_MODES, isInrCurrency, type OcRoundOffMode } from '@/lib/oc-calc'
import { isWholeNumberUom } from '@/lib/grn-receipts'
import { CreateInvoiceFlow } from './CreateInvoiceFlow'
import { creationModeLabel, formatDate, jsonFetcher, money, newRequestKey, todayIso } from './shared'

interface DraftRecord {
  id: string
  creation_mode: InvoiceCreationMode
  numbering_mode: InvoiceNumberingMode
  manual_invoice_number: string | null
  invoice_date: string | null
  lines: Array<{ ocLineIndex: number; quantity: number; serialNumbers?: string[] }>
  invoice_details?: InvoiceDetails | null
  amounts?: Record<string, unknown> | null
}

interface AmendRecord extends DraftRecord {
  invoice_number: string | null
  amendment_number: number
}

interface Props {
  orderId: string
  mode: InvoiceCreationMode
  draft?: DraftRecord
  /** A created Invoice being amended: its number, numbering mode and source OC stay locked. */
  amendInvoice?: AmendRecord
}

export function InvoicePrepareForm({ orderId, mode, draft, amendInvoice }: Props) {
  const { data, error, isLoading, mutate } = useSWR(
    `/api/invoices/availability?orderId=${encodeURIComponent(orderId)}${
      amendInvoice ? `&excludeInvoiceId=${encodeURIComponent(amendInvoice.id)}` : ''
    }`,
    jsonFetcher,
    { revalidateOnFocus: false, revalidateOnReconnect: false },
  )

  if (isLoading) {
    return (
      <div className="py-20 text-center text-gray-400 text-sm">
        <Loader2 size={22} className="animate-spin mx-auto mb-2" />
        Loading OC details...
      </div>
    )
  }
  if (error || !data) {
    return (
      <div className="max-w-xl mx-auto mt-10">
        <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          {(error as Error)?.message || 'Could not load the source OC.'}
        </p>
        <Link href="/dashboard/invoices" className="inline-block mt-4 text-sm text-blue-600 hover:underline">
          Back to Invoices
        </Link>
      </div>
    )
  }
  return (
    <PrepareBody
      data={data}
      mode={draft?.creation_mode ?? amendInvoice?.creation_mode ?? mode}
      draft={draft}
      amendInvoice={amendInvoice}
      onRefresh={() => {
        void mutate()
      }}
    />
  )
}

function PrepareBody({
  data,
  mode: savedMode,
  draft,
  amendInvoice,
  onRefresh,
}: {
  data: any
  mode: InvoiceCreationMode
  draft?: DraftRecord
  amendInvoice?: AmendRecord
  onRefresh: () => void
}) {
  const router = useRouter()
  const order = data.order
  const availability: LineAvailability[] = data.lines
  const canCreate: boolean = data.canCreate
  const hasInvoiced: boolean = data.hasInvoicedQuantity
  const isAmend = !!amendInvoice
  // An amendment can change quantities on any created Invoice, so it always uses the editable line view.
  const mode: InvoiceCreationMode = isAmend ? 'partial' : savedMode
  const source = amendInvoice ?? draft

  const initial = useMemo(() => {
    const selection: Record<number, { checked: boolean; qty: string }> = {}
    const serials: Record<number, string[]> = {}
    for (const l of source?.lines ?? []) {
      selection[l.ocLineIndex] = { checked: true, qty: String(l.quantity) }
      if (Array.isArray(l.serialNumbers)) serials[l.ocLineIndex] = l.serialNumbers.map((s) => String(s ?? ''))
    }
    return {
      serials,
      numberingMode: (source?.numbering_mode ?? 'automatic') as InvoiceNumberingMode,
      manualNumber: source?.manual_invoice_number ?? '',
      invoiceDate: source?.invoice_date ?? todayIso(),
      selection,
      details: readStoredInvoiceDetails(source?.invoice_details, defaultInvoiceDetails(order)),
      // A saved draft / Invoice keeps its own charges; a new Invoice starts from the OC only when it is
      // the first Full Invoice, and blank otherwise.
      pricing: source
        ? savedInvoicePricing(source, order)
        : defaultInvoicePricing(order, savedMode === 'full' && !data.hasInvoicedQuantity),
    }
  }, [source, order, savedMode, data.hasInvoicedQuantity])

  const [numberingMode, setNumberingMode] = useState<InvoiceNumberingMode>(initial.numberingMode)
  const [manualNumber, setManualNumber] = useState(initial.manualNumber)
  const [invoiceDate, setInvoiceDate] = useState(initial.invoiceDate)
  const [selection, setSelection] = useState(initial.selection)
  const [details, setDetails] = useState<InvoiceDetails>(initial.details)
  const [pricing, setPricing] = useState<InvoicePricing>(initial.pricing)
  const [serials, setSerials] = useState<Record<number, string[]>>(initial.serials)
  const ocLines: any[] = order.line_items ?? []
  const setSerial = (idx: number, pos: number, value: string) =>
    setSerials((s) => {
      const next = [...(s[idx] ?? [])]
      while (next.length <= pos) next.push('')
      next[pos] = value
      return { ...s, [idx]: next }
    })
  const submitLock = useRef(false)
  const requestKey = useRef(newRequestKey())
  const setDetail = <K extends keyof InvoiceDetails>(key: K, value: InvoiceDetails[K]) =>
    setDetails((d) => ({ ...d, [key]: value }))
  const setPrice = <K extends keyof InvoicePricing>(key: K, value: InvoicePricing[K]) =>
    setPricing((p) => ({ ...p, [key]: value }))
  const interstate = resolveTaxType(order) === 'interstate'
  const inr = isInrCurrency(order.currency)
  const [duplicateWarning, setDuplicateWarning] = useState('')
  const [formError, setFormError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState<'' | 'draft' | 'issue'>('')
  const [confirmChangeOc, setConfirmChangeOc] = useState(false)
  const [changingOc, setChangingOc] = useState(false)

  const isDirty =
    numberingMode !== initial.numberingMode ||
    manualNumber !== initial.manualNumber ||
    invoiceDate !== initial.invoiceDate ||
    JSON.stringify(details) !== JSON.stringify(initial.details) ||
    JSON.stringify(pricing) !== JSON.stringify(initial.pricing) ||
    JSON.stringify(selection) !== JSON.stringify(initial.selection) ||
    JSON.stringify(serials) !== JSON.stringify(initial.serials)

  const selectedLines: InvoiceLineInput[] = useMemo(() => {
    // One Pump Sr No per pump, kept in step with the quantity; Component lines carry none.
    const withSerials = (ocLineIndex: number, quantity: number): InvoiceLineInput => {
      if (!isPumpLine(ocLines[ocLineIndex])) return { ocLineIndex, quantity }
      const count = Number.isInteger(quantity) && quantity > 0 ? quantity : 0
      return { ocLineIndex, quantity, serialNumbers: Array.from({ length: count }, (_, i) => serials[ocLineIndex]?.[i] ?? '') }
    }
    if (mode === 'full') {
      return availability
        .filter((l) => l.remainingQty > 0)
        .map((l) => withSerials(l.ocLineIndex, l.remainingQty))
    }
    return availability
      .filter((l) => selection[l.ocLineIndex]?.checked)
      .map((l) => withSerials(l.ocLineIndex, Number.parseFloat(selection[l.ocLineIndex]?.qty ?? '')))
  }, [mode, availability, selection, serials, ocLines])

  const lineProblem = useMemo(() => validateInvoiceLines(selectedLines, availability), [selectedLines, availability])
  const serialProblem = useMemo(() => validateSerialNumbers(selectedLines, ocLines), [selectedLines, ocLines])

  // Current Stock: read-only, fetched fresh from Inventory whenever preparation opens or an item changes.
  // Display only - it never limits the Invoice Qty and is never saved on the Invoice.
  const stockCodes = useMemo(
    () => Array.from(new Set(availability.map((l) => (l.productCode ?? '').trim()).filter(Boolean))).sort(),
    [availability],
  )
  const { data: stockData, isLoading: stockLoading } = useSWR<{
    stock?: Record<string, { currentStock: number; uom: string | null }>
  }>(
    stockCodes.length > 0 ? `/api/orders/current-stock?codes=${encodeURIComponent(stockCodes.join(','))}` : null,
    jsonFetcher,
    { revalidateOnFocus: false, revalidateOnMount: true, dedupingInterval: 0 },
  )

  // A resumed Full / Remaining Balance draft whose OC balances moved must be reviewed before creation.
  const [reviewedChanges, setReviewedChanges] = useState(false)
  const draftBalanceChanges = useMemo(() => {
    if (!draft || isAmend || mode !== 'full') return []
    const saved = new Map(draft.lines.map((l) => [l.ocLineIndex, roundQty(Number(l.quantity))]))
    const out: string[] = []
    for (const a of availability) {
      const was = saved.get(a.ocLineIndex) ?? 0
      if (roundQty(a.remainingQty) !== was) {
        out.push(`Line ${a.ocLineIndex + 1}: saved ${was}, now ${a.remainingQty}`)
      }
    }
    return out
  }, [draft, isAmend, mode, availability])
  const draftStaleLines = useMemo(() => {
    if (!draft || isAmend || mode !== 'partial') return []
    return draft.lines
      .filter((l) => {
        const a = availability[l.ocLineIndex]
        return !a || roundQty(Number(l.quantity)) > a.remainingQty
      })
      .map((l) => `Line ${l.ocLineIndex + 1}: saved quantity ${l.quantity} is more than the remaining ${availability[l.ocLineIndex]?.remainingQty ?? 0}`)
  }, [draft, isAmend, mode, availability])
  const needsReview = draftBalanceChanges.length > 0 && !reviewedChanges

  const computed = useMemo(() => {
    if (lineProblem || selectedLines.length === 0) return null
    try {
      return computeInvoice(order, selectedLines, availability, data.prior, pricing)
    } catch {
      return null
    }
  }, [lineProblem, selectedLines, order, availability, data.prior, pricing])

  // Advance Paid: typed per new Invoice (default 0); on an amendment it is the recorded Advance Applied and read-only.
  const recordedAdvance = Number(amendInvoice?.amounts?.advanceApplied ?? 0) || 0
  const advanceCheck = useMemo(
    () => (computed ? checkAdvancePaid(details.advancePaid, computed.calc.grandTotal) : { advance: 0, error: '' }),
    [computed, details.advancePaid],
  )
  const advanceInUse = isAmend ? recordedAdvance : advanceCheck.advance
  const advanceError = isAmend
    ? computed && computed.calc.grandTotal < recordedAdvance
      ? `The amended Grand Total is below the Advance Paid already recorded (${recordedAdvance.toFixed(2)}).`
      : ''
    : advanceCheck.error

  // Amendment only: recorded advance and later payments are shown read-only and the revised total may not fall below them.
  const { data: paidData } = useSWR(
    isAmend ? `/api/invoices/${encodeURIComponent(amendInvoice.id)}/payments` : null,
    jsonFetcher,
    { revalidateOnFocus: false },
  )
  const paySummary: { advanceApplied: number; paid: number; totalPaid: number } | undefined = paidData?.summary
  const paidError =
    isAmend && computed && paySummary && computed.calc.grandTotal < paySummary.totalPaid
      ? `The revised Grand Total (${money(computed.calc.grandTotal, order.currency)}) is below the Total Paid already recorded (${money(paySummary.totalPaid, order.currency)}). The amendment cannot be saved. Raise the Grand Total, or correct a mistaken payment from the saved Invoice screen first.`
      : ''

  const toggleLine = (idx: number, checked: boolean, remaining: number) =>
    setSelection((s) => ({
      ...s,
      [idx]: { checked, qty: checked ? (s[idx]?.qty || String(remaining)) : (s[idx]?.qty ?? '') },
    }))
  const setQty = (idx: number, qty: string) =>
    setSelection((s) => ({ ...s, [idx]: { checked: s[idx]?.checked ?? true, qty } }))

  async function checkDuplicate() {
    const value = manualNumber.trim()
    if (numberingMode !== 'manual' || !value) {
      setDuplicateWarning('')
      return
    }
    try {
      const res = await fetch(`/api/invoices/check-number?number=${encodeURIComponent(value)}`)
      const json = await res.json()
      setDuplicateWarning(json.exists ? `Invoice Number "${value}" already belongs to another Invoice.` : '')
    } catch {
      /* final creation enforces uniqueness regardless */
    }
  }

  async function submit(action: 'draft' | 'issue') {
    if (submitLock.current) return
    setFormError('')
    setNotice('')
    const boxesOrPricingProblem = validateInvoiceDetails(details, false) || validateInvoicePricing(pricing)
    if (boxesOrPricingProblem) return setFormError(boxesOrPricingProblem)
    if (action === 'issue') {
      const transportProblem = validateInvoiceDetails(details, true)
      if (transportProblem) return setFormError(transportProblem)
      if (!invoiceDate) {
        return setFormError(isAmend ? 'Invoice Date is required to save the amendment.' : 'Invoice Date is required to create the Invoice.')
      }
      if (!isAmend && numberingMode === 'manual' && !manualNumber.trim()) {
        return setFormError('Enter an Invoice Number, or switch Invoice Number to Automatic.')
      }
      if (lineProblem) return setFormError(lineProblem)
      if (serialProblem) return setFormError(serialProblem)
      if (!isAmend && computed && advanceCheck.error) return setFormError(advanceCheck.error)
      if (isAmend && computed && computed.calc.grandTotal < recordedAdvance) {
        return setFormError(
          `The amended Grand Total (${computed.calc.grandTotal.toFixed(2)}) is below the Advance Paid already recorded (${recordedAdvance.toFixed(2)}).`,
        )
      }
      if (paidError) return setFormError(paidError)
      if (needsReview) return setFormError('Quantities changed since this draft was saved. Review them and tick the confirmation before creating the Invoice.')
      if (computed?.discountError) return setFormError(computed.discountError)
    }
    submitLock.current = true
    let navigatingToSavedInvoice = false
    setBusy(action)
    try {
      const lines = mode === 'full' ? [] : selectedLines.filter((l) => Number.isFinite(l.quantity) && l.quantity > 0)
      const serialPayload = selectedLines
        .filter((l) => l.serialNumbers)
        .map((l) => ({ ocLineIndex: l.ocLineIndex, serialNumbers: l.serialNumbers }))
      const payload = isAmend
        ? {
            action: 'amend',
            expectedAmendmentNumber: amendInvoice.amendment_number,
            invoiceDate,
            serials: serialPayload,
            lines,
            details,
            pricing,
          }
        : {
            action,
            orderId: order.id,
            mode,
            numberingMode,
            manualInvoiceNumber: manualNumber,
            invoiceDate,
            serials: serialPayload,
            lines,
            details,
            pricing,
            ...(action === 'issue' ? { requestKey: requestKey.current } : {}),
            ...(action === 'issue' && mode === 'full'
              ? { expectedLines: selectedLines.map((l) => ({ ocLineIndex: l.ocLineIndex, quantity: l.quantity })) }
              : {}),
          }
      const target = isAmend ? amendInvoice.id : draft?.id
      const res = await fetch(target ? `/api/invoices/${target}` : '/api/invoices', {
        method: target ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        if (json.field === 'invoiceNumber') setDuplicateWarning(json.error)
        if (json.code === 'balance_changed') onRefresh()
        setFormError(json.error || (isAmend ? 'Could not save the amendment.' : 'Could not save the Invoice.'))
        return
      }
      if (isAmend) {
        router.push(`/dashboard/invoices/${amendInvoice.id}`)
      } else if (action === 'issue') {
        if (!json?.invoice?.id || !json?.invoice?.invoice_number) {
          setFormError('The server did not confirm the saved Invoice number. Check the Invoices list before retrying.');
          return
        }
        // A resumed draft uses this same URL; a full navigation avoids SWR showing the stale draft.
        // Keep the submit lock in place until the saved record is loaded.
        navigatingToSavedInvoice = true
        window.location.assign(`/dashboard/invoices/${encodeURIComponent(json.invoice.id)}?created=1`)
        return
      } else if (!draft) {
        router.replace(`/dashboard/invoices/${json.invoice.id}?saved=1`)
      } else {
        setNotice('Draft saved. No Invoice has been issued and no OC quantity has been used.')
        router.refresh()
      }
    } catch {
      setFormError('Could not reach the server. Please try again.')
    } finally {
      if (!navigatingToSavedInvoice) {
        submitLock.current = false
        setBusy('')
      }
    }
  }

  const cur = order.currency
  const fieldClass =
    'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100 disabled:text-gray-500'
const getToday = () => {
  const d = new Date();
  const offset = d.getTimezoneOffset();
  const local = new Date(d.getTime() - offset * 60 * 1000);
  return local.toISOString().split("T")[0];
};

const today = getToday();
  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/dashboard/invoices" className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700">
            <ArrowLeft size={13} /> Invoices
          </Link>
          <h1 className="text-xl font-semibold text-gray-800 mt-1">
            {isAmend ? `Amend Invoice ${amendInvoice.invoice_number ?? ''}` : draft ? 'Resume draft Invoice' : 'New Invoice'}
            <span className="ml-2 text-sm font-normal text-gray-500">
              {isAmend ? `Amendment ${amendInvoice.amendment_number} → ${amendInvoice.amendment_number + 1}` : creationModeLabel(mode, hasInvoiced)}
            </span>
          </h1>
        </div>
      </div>

      {/* Source OC — fixed once preparation begins */}
      <section className="bg-white border border-gray-200 rounded-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-8 gap-y-2 text-sm">
            <div>
              <p className="text-xs text-gray-500">Source OC</p>
              <p className="font-semibold text-gray-800">{order.order_number}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500">OC Date</p>
              <p className="text-gray-800">{formatDate(order.created_at)}</p>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <p className="text-xs text-gray-500">Customer</p>
              <p className="text-gray-800">{order.customer_name || '—'}</p>
            </div>
          </div>
          {isAmend ? (
            <p className="text-xs text-gray-400 max-w-[220px] text-right">The source OC and Invoice Number of a created Invoice cannot be changed.</p>
          ) : draft ? (
            <p className="text-xs text-gray-400 max-w-[220px] text-right">The source OC of a saved draft cannot be changed.</p>
          ) : (
            <button
              type="button"
              onClick={() => (isDirty ? setConfirmChangeOc(true) : setChangingOc(true))}
              className="px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 text-xs font-medium"
            >
              Change OC
            </button>
          )}
        </div>
      </section>

      {!canCreate && (
        <p role="alert" className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
          Every quantity on this OC has already been invoiced, so this Invoice cannot be created.
        </p>
      )}

      {draftBalanceChanges.length > 0 && (
        <div role="alert" className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
          <p className="font-medium">The remaining OC quantities changed since this draft was saved.</p>
          <ul className="mt-1 list-disc pl-5 text-xs">
            {draftBalanceChanges.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <p className="mt-1 text-xs">The quantities and totals below are recalculated from the current balance. Your draft has not been lost.</p>
          <label className="mt-2 flex items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={reviewedChanges}
              onChange={(e) => setReviewedChanges(e.target.checked)}
              className="h-4 w-4 accent-blue-600"
            />
            I have reviewed the updated quantities and totals
          </label>
        </div>
      )}
      {draftStaleLines.length > 0 && (
        <div role="alert" className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
          <p className="font-medium">Some saved quantities are no longer available, so the Invoice cannot be created yet.</p>
          <ul className="mt-1 list-disc pl-5 text-xs">
            {draftStaleLines.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <p className="mt-1 text-xs">Reduce or deselect the affected lines. Your draft has not been lost.</p>
        </div>
      )}

      {/* Invoice Number and Date */}
      <section className="bg-white border border-gray-200 rounded-xl p-4">
        <h2 className="text-sm font-semibold text-gray-800 mb-3">Invoice Details</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label htmlFor="invoice-number" className="block text-xs font-medium text-gray-600 mb-1">Invoice Number</label>
            {isAmend ? (
              <input
                id="invoice-number"
                value={amendInvoice.invoice_number ?? ''}
                readOnly
                disabled
                className={fieldClass}
              />
            ) : numberingMode === 'manual' ? (
              <input
                id="invoice-number"
                value={manualNumber}
                maxLength={INVOICE_NUMBER_MAX_LENGTH}
                onChange={(e) => {
                  setManualNumber(e.target.value)
                  setDuplicateWarning('')
                }}
                onBlur={checkDuplicate}
                placeholder="Enter Invoice Number"
                className={fieldClass}
                aria-invalid={!!duplicateWarning}
              />
            ) : (
              <input
                id="invoice-number"
                value=""
                readOnly
                disabled
                placeholder="Assigned when the Invoice is created"
                className={fieldClass}
              />
            )}
            {duplicateWarning && (
              <p role="alert" className="mt-1 text-xs text-red-600 flex items-start gap-1">
                <AlertTriangle size={12} className="mt-0.5 shrink-0" /> {duplicateWarning}
              </p>
            )}
          </div>
          <div>
            <p id="numbering-label" className="block text-xs font-medium text-gray-600 mb-1">Numbering</p>
            <div role="radiogroup" aria-labelledby="numbering-label" className="inline-flex rounded-lg border border-gray-300 overflow-hidden">
              {(['automatic', 'manual'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={numberingMode === m}
                  disabled={isAmend}
                  onClick={() => {
                    setNumberingMode(m)
                    setDuplicateWarning('')
                  }}
                  className={`px-4 py-2 text-sm font-medium ${
                    numberingMode === m ? 'bg-blue-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  {m === 'automatic' ? 'Automatic' : 'Manual'}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="invoice-date" className="block text-xs font-medium text-gray-600 mb-1">
              Invoice Date <span className="text-red-500">*</span>
            </label>
            <input
              id="invoice-date"
              type="date"
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              className={fieldClass}
              required
            />
          </div>
          <div>
            <label htmlFor="inv-eway-number" className="block text-xs font-medium text-gray-600 mb-1">
              E Way Bill Number <span className="text-red-500">*</span>
            </label>
            <input
              id="inv-eway-number"
              value={details.eWayBillNumber}
              maxLength={200}
              onChange={(e) => setDetail('eWayBillNumber', e.target.value)}
              className={fieldClass}
              required
            />
          </div>
          <div>
            <label htmlFor="inv-eway-date" className="block text-xs font-medium text-gray-600 mb-1">
              E Way Bill Date <span className="text-red-500">*</span>
            </label>
            <input
              id="inv-eway-date"
              type="date"
              max={today} 
              value={details.eWayBillDate}
              onChange={(e) => setDetail('eWayBillDate', e.target.value)}
              className={fieldClass}
              required
            />
          </div>
          <div>
            <label htmlFor="inv-transporter-gstin" className="block text-xs font-medium text-gray-600 mb-1">Transporter GSTIN</label>
            <input
              id="inv-transporter-gstin"
              value={details.transporterGstin}
              maxLength={200}
              onChange={(e) => setDetail('transporterGstin', e.target.value)}
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="inv-vehicle" className="block text-xs font-medium text-gray-600 mb-1">Vehicle Number</label>
            <input
              id="inv-vehicle"
              value={details.vehicleNumber}
              maxLength={200}
              onChange={(e) => setDetail('vehicleNumber', e.target.value)}
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="inv-boxes" className="block text-xs font-medium text-gray-600 mb-1">No of Boxes</label>
            <input
              id="inv-boxes"
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              value={details.noOfBoxes}
              onChange={(e) => setDetail('noOfBoxes', e.target.value)}
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="inv-gross-weight" className="block text-xs font-medium text-gray-600 mb-1">Gross Weight (kg)</label>
            <input
              id="inv-gross-weight"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              value={details.grossWeight}
              onChange={(e) => setDetail('grossWeight', e.target.value)}
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="inv-payment-date" className="block text-xs font-medium text-gray-600 mb-1">
              Payment Date <span className="text-red-500">*</span>
            </label>
            <input
              id="inv-payment-date"
              type="date"
              value={details.paymentDate}
              onChange={(e) => setDetail('paymentDate', e.target.value)}
              className={fieldClass}
              required
            />
          </div>
          <div>
            <label htmlFor="inv-advance-paid" className="block text-xs font-medium text-gray-600 mb-1">
              Advance Paid ({cur}){isAmend ? ' (recorded)' : ''}
            </label>
            {isAmend ? (
              <input
                id="inv-advance-paid"
                value={recordedAdvance.toFixed(2)}
                readOnly
                disabled
                className={fieldClass}
              />
            ) : (
              <input
                id="inv-advance-paid"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                value={details.advancePaid}
                onChange={(e) => setDetail('advancePaid', e.target.value)}
                className={fieldClass}
                aria-invalid={!!advanceError}
              />
            )}
            {advanceError && <p role="alert" className="mt-1 text-xs text-red-600">{advanceError}</p>}
          </div>
        </div>
      </section>

      {isAmend && (
        <section aria-label="Recorded payments" className="bg-white border border-gray-200 rounded-xl p-4">
          <h2 className="text-sm font-semibold text-gray-800">Payment Details (recorded, read-only)</h2>
          <p className="text-xs text-gray-500 mt-0.5 mb-3">
            Amending never changes, refunds or transfers payments. Mistaken payments are corrected from the saved Invoice screen.
          </p>
          {paySummary ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
              <div>
                <p className="text-xs text-gray-500">Advance Applied</p>
                <p className="font-semibold text-gray-800 tabular-nums">{money(paySummary.advanceApplied, cur)}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Later Payments Received</p>
                <p className="font-semibold text-gray-800 tabular-nums">{money(paySummary.paid, cur)}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Total Paid</p>
                <p className="font-semibold text-gray-800 tabular-nums">{money(paySummary.totalPaid, cur)}</p>
              </div>
            </div>
          ) : (
            <p className="text-xs text-gray-400">Loading recorded payments...</p>
          )}
          {paidError && <p role="alert" className="mt-3 text-xs text-red-600">{paidError}</p>}
        </section>
      )}

      {/* Logistic details: prefilled from the OC, editable for this Invoice only */}
      <section className="bg-white border border-gray-200 rounded-xl p-4">
        <h2 className="text-sm font-semibold text-gray-800">Logistic Details</h2>
        <p className="text-xs text-gray-500 mt-0.5 mb-3">Prefilled from the OC. Changes apply to this Invoice only and never alter the OC.</p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label htmlFor="inv-transporter" className="block text-xs font-medium text-gray-600 mb-1">Transporter Name</label>
            <input
              id="inv-transporter"
              value={details.transporterName}
              maxLength={200}
              onChange={(e) => setDetail('transporterName', e.target.value)}
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="inv-insurance" className="block text-xs font-medium text-gray-600 mb-1">Transit Insurance</label>
            <select
              id="inv-insurance"
              value={details.transitInsurance}
              onChange={(e) => setDetail('transitInsurance', e.target.value as InvoiceDetails['transitInsurance'])}
              className={fieldClass}
            >
              <option value="">Not specified</option>
              <option value="customer">Customer Scope</option>
              <option value="vithram">Vithram Scope</option>
            </select>
          </div>
          <div>
            <label htmlFor="inv-freight" className="block text-xs font-medium text-gray-600 mb-1">Freight Responsibility</label>
            <select
              id="inv-freight"
              value={details.freightResponsibility}
              onChange={(e) => setDetail('freightResponsibility', e.target.value as InvoiceDetails['freightResponsibility'])}
              className={fieldClass}
            >
              <option value="">Not specified</option>
              <option value="prepaid">Prepaid</option>
              <option value="to_pay">To Pay</option>
            </select>
          </div>
          <div>
            <label htmlFor="inv-dispatch" className="block text-xs font-medium text-gray-600 mb-1">Dispatch Location</label>
            <input
              id="inv-dispatch"
              value={details.dispatchLocation}
              maxLength={200}
              onChange={(e) => setDetail('dispatchLocation', e.target.value)}
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="inv-mode" className="block text-xs font-medium text-gray-600 mb-1">Transport Mode</label>
            <input
              id="inv-mode"
              value={details.transportMode}
              maxLength={200}
              onChange={(e) => setDetail('transportMode', e.target.value)}
              className={fieldClass}
            />
          </div>
        </div>
      </section>

      {/* Lines */}
      <section className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100">
          <h2 className="text-sm font-semibold text-gray-800">Items</h2>
          <p className="text-xs text-gray-500 mt-0.5">
            {mode === 'full'
              ? hasInvoiced
                ? 'Only quantities not already invoiced are included. Quantities are read-only.'
                : 'All remaining OC quantities are included. Quantities are read-only.'
              : 'Select the lines to invoice and enter quantities. A quantity cannot exceed the remaining balance.'}
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-gray-500 uppercase tracking-wide bg-gray-50">
                {mode === 'partial' && <th className="px-4 py-2.5 w-10"><span className="sr-only">Select</span></th>}
                <th className="text-left px-3 py-2.5 font-semibold">Item</th>
                <th className="text-right px-3 py-2.5 font-semibold">Current Stock</th>
                <th className="text-right px-3 py-2.5 font-semibold">Ordered Qty</th>
                <th className="text-right px-3 py-2.5 font-semibold">Already Invoiced Qty</th>
                <th className="text-right px-3 py-2.5 font-semibold">Remaining Qty</th>
                <th className="text-right px-3 py-2.5 font-semibold">Invoice Qty</th>
                <th className="text-right px-4 py-2.5 font-semibold">Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {availability.map((l) => {
                const sel = selection[l.ocLineIndex]
                const disabled = l.remainingQty <= 0
                const qtyNum = Number.parseFloat(sel?.qty ?? '')
                const over = sel?.checked && Number.isFinite(qtyNum) && roundQty(qtyNum) > l.remainingQty
                const serialLine = selectedLines.find((s) => s.ocLineIndex === l.ocLineIndex)
                const serialList = serialLine?.serialNumbers ?? []
                return (
                  <Fragment key={l.ocLineIndex}>
                  <tr className={disabled ? 'bg-gray-50/70 text-gray-400' : ''}>
                    {mode === 'partial' && (
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          aria-label={`Select line ${l.ocLineIndex + 1}`}
                          checked={!!sel?.checked}
                          disabled={disabled}
                          onChange={(e) => toggleLine(l.ocLineIndex, e.target.checked, l.remainingQty)}
                          className="h-4 w-4 accent-blue-600"
                        />
                      </td>
                    )}
                    <td className="px-3 py-3">
                      <p className={`font-medium ${disabled ? '' : 'text-gray-800'}`}>{l.description || '—'}</p>
                      <p className="text-xs text-gray-500">{l.productCode}{l.hsnCode ? ` · HSN ${l.hsnCode}` : ''}</p>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-xs">
                      {(() => {
                        const s = stockData?.stock?.[(l.productCode ?? '').trim()]
                        if (s) {
                          return (
                            <span className="text-gray-700" title="Read-only. Taken from Inventory.">
                              {s.currentStock} {s.uom ?? l.uom}
                            </span>
                          )
                        }
                        return (
                          <span className="text-gray-400">{stockLoading && l.productCode ? 'Checking stock…' : 'Stock not available'}</span>
                        )
                      })()}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">{l.orderedQty} {l.uom}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{l.invoicedQty}</td>
                    <td className="px-3 py-3 text-right tabular-nums font-medium">{l.remainingQty}</td>
                    <td className="px-3 py-3 text-right">
                      {mode === 'full' ? (
                        <span className="tabular-nums">{l.remainingQty}</span>
                      ) : (
                        <input
                          type="number"
                          min={0}
                          max={l.remainingQty}
                          step={isWholeNumberUom(l.uom) ? 1 : 'any'}
                          aria-label={`Invoice quantity for line ${l.ocLineIndex + 1}`}
                          value={sel?.qty ?? ''}
                          disabled={!sel?.checked || disabled}
                          onChange={(e) => setQty(l.ocLineIndex, e.target.value)}
                          className={`w-24 border rounded-lg px-2 py-1.5 text-sm text-right tabular-nums text-gray-900 disabled:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                            over ? 'border-red-400' : 'border-gray-300'
                          }`}
                        />
                      )}
                      {over && <p className="text-[11px] text-red-600 mt-1">Max {l.remainingQty}</p>}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{money(l.rate, cur)}</td>
                  </tr>
                  {serialList.length > 0 && (
                    <tr>
                      <td colSpan={mode === 'partial' ? 8 : 7} className="px-4 pb-3 pt-0 bg-white">
                        <p className="text-xs font-medium text-gray-600 mb-1.5">
                          Pump Sr No <span className="text-red-500">*</span>
                          <span className="font-normal text-gray-400"> — one per pump ({serialList.length} required)</span>
                        </p>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                          {serialList.map((value, pos) => (
                            <input
                              key={pos}
                              value={value}
                              maxLength={100}
                              placeholder={`Pump ${pos + 1} Sr No`}
                              aria-label={`Pump Sr No ${pos + 1} for line ${l.ocLineIndex + 1}`}
                              onChange={(e) => setSerial(l.ocLineIndex, pos, e.target.value)}
                              className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Packing / Freight Charges: entered per Invoice, separate from goods, never discounted or prorated */}
      <section className="bg-white border border-gray-200 rounded-xl p-4">
        <h2 className="text-sm font-semibold text-gray-800">Packing and Freight Charges</h2>
        <p className="text-xs text-gray-500 mt-0.5 mb-3">
          Enter the charges for this Invoice only. Leave blank for none. They are not goods, receive no discount, are taxed separately and never change the OC.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {([
            { key: 'packing', label: 'Packing Charges' },
            { key: 'freight', label: 'Freight Charges' },
          ] as const).map(({ key, label }) => {
            const rateKeys = interstate
              ? ([['igst', 'IGST %']] as const)
              : ([['cgst', 'CGST %'], ['sgst', 'SGST %']] as const)
            return (
              <div key={key} className="space-y-3">
                <div>
                  <label htmlFor={`inv-${key}-amount`} className="block text-xs font-medium text-gray-600 mb-1">{label} ({cur})</label>
                  <input
                    id={`inv-${key}-amount`}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    value={pricing[`${key}Amount` as const]}
                    onChange={(e) => setPrice(`${key}Amount` as const, e.target.value)}
                    className={fieldClass}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {rateKeys.map(([rk, rl]) => {
                    const field = `${key}${rk[0].toUpperCase()}${rk.slice(1)}Rate` as keyof InvoicePricing
                    return (
                      <div key={rk}>
                        <label htmlFor={`inv-${key}-${rk}`} className="block text-xs font-medium text-gray-600 mb-1">{rl}</label>
                        <input
                          id={`inv-${key}-${rk}`}
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="any"
                          value={pricing[field] as string}
                          onChange={(e) => setPrice(field, e.target.value as never)}
                          className={fieldClass}
                        />
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* Totals preview */}
      <section className="bg-white border border-gray-200 rounded-xl p-4">
        <h2 className="text-sm font-semibold text-gray-800 mb-3">Invoice Total</h2>
        {computed?.discountError && (
          <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3 mb-3">
            {computed.discountError}
          </p>
        )}
        {computed ? (
          <dl className="max-w-sm ml-auto text-sm space-y-1.5">
            <Row label="Subtotal" value={money(computed.calc.subtotal, cur)} />
            {computed.calc.discountAmount > 0 && <Row label="Discount" value={`- ${money(computed.calc.discountAmount, cur)}`} />}
            {computed.calc.packing.amount > 0 && <Row label="Packing Charges" value={money(computed.calc.packing.amount, cur)} />}
            {computed.calc.freight.amount > 0 && <Row label="Freight Charges" value={money(computed.calc.freight.amount, cur)} />}
            {computed.calc.interstate ? (
              <Row label="IGST" value={money(computed.calc.igstTotal, cur)} />
            ) : (
              <>
                <Row label="CGST" value={money(computed.calc.cgstTotal, cur)} />
                <Row label="SGST" value={money(computed.calc.sgstTotal, cur)} />
              </>
            )}
            <Row label="Grand Total Before Round Off" value={money(computed.calc.grandTotalBeforeRoundOff, cur)} />
            <div className="flex items-center justify-between gap-3 text-gray-600">
              <label htmlFor="inv-round-off">Round Off</label>
              <select
                id="inv-round-off"
                value={inr ? pricing.roundOffMode : 'none'}
                disabled={!inr}
                onChange={(e) => setPrice('roundOffMode', e.target.value as OcRoundOffMode)}
                className="border border-gray-300 rounded-lg px-2 py-1 text-sm text-gray-900 bg-white disabled:bg-gray-100 disabled:text-gray-500"
              >
                {OC_ROUND_OFF_MODES.map((m) => (
                  <option key={m} value={m}>{OC_ROUND_OFF_LABELS[m]}</option>
                ))}
              </select>
            </div>
            {!inr && <p className="text-[11px] text-gray-400 text-right">Whole-rupee rounding applies to INR Invoices only.</p>}
            <Row
              label="Round-off Adjustment"
              value={`${computed.calc.roundOffAdjustment > 0 ? '+ ' : computed.calc.roundOffAdjustment < 0 ? '- ' : ''}${money(Math.abs(computed.calc.roundOffAdjustment), cur)}`}
            />
            <div className="flex justify-between pt-2 border-t border-gray-200 font-semibold text-gray-900">
              <dt>Grand Total</dt>
              <dd className="tabular-nums">{money(computed.calc.grandTotal, cur)}</dd>
            </div>
            <Row label="Advance Paid" value={`- ${money(advanceInUse, cur)}`} />
            <div className="flex justify-between font-semibold text-gray-900">
              <dt>Amount Payable</dt>
              <dd className="tabular-nums">{money(amountPayable(computed.calc.grandTotal, advanceInUse), cur)}</dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-gray-400">
            {mode === 'partial' && selectedLines.length === 0
              ? 'Select at least one line to see the total.'
              : lineProblem || 'Total unavailable.'}
          </p>
        )}
      </section>

      {formError && (
        <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3">{formError}</p>
      )}
      {notice && (
        <p role="status" className="text-sm text-green-700 bg-green-50 border border-green-200 rounded-lg px-4 py-3">{notice}</p>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3 pb-8">
        <Link href="/dashboard/invoices" className="px-4 py-2 rounded-lg text-sm text-gray-600 hover:bg-gray-100">
          Close without saving
        </Link>
        {!isAmend && (
          <button
            type="button"
            onClick={() => submit('draft')}
            disabled={!!busy || !canCreate}
            className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 text-sm font-medium disabled:opacity-50"
          >
            {busy === 'draft' ? 'Saving...' : 'Save Draft'}
          </button>
        )}
        <button
          type="button"
          onClick={() => submit('issue')}
          disabled={!!busy || (!isAmend && !canCreate) || needsReview || !!computed?.discountError}
          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-50"
        >
          {isAmend ? (busy === 'issue' ? 'Saving amendment...' : 'Save Amendment') : busy === 'issue' ? 'Creating...' : 'Create Invoice'}
        </button>
      </div>

      {confirmChangeOc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div role="alertdialog" aria-modal="true" aria-label="Discard unsaved entries" className="bg-white rounded-xl shadow-2xl w-full max-w-md p-5">
            <h2 className="text-base font-semibold text-gray-800">Discard unsaved entries?</h2>
            <p className="text-sm text-gray-600 mt-2">
              Choosing a different OC restarts the Invoice. The numbering, Invoice Number, Invoice Date and quantities you
              entered for OC {order.order_number} will be discarded and will not be carried over.
            </p>
            <div className="flex justify-end gap-3 mt-5">
              <button
                type="button"
                onClick={() => setConfirmChangeOc(false)}
                className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 text-sm font-medium"
              >
                Keep editing
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmChangeOc(false)
                  setChangingOc(true)
                }}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-medium"
              >
                Discard and choose another OC
              </button>
            </div>
          </div>
        </div>
      )}

      {changingOc && <CreateInvoiceFlow onClose={() => setChangingOc(false)} />}
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-gray-600">
      <dt>{label}</dt>
      <dd className="tabular-nums text-gray-800">{value}</dd>
    </div>
  )
}
