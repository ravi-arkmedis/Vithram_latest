/**
 * Invoice maths shared by the preparation page (browser) and /api/invoices
 * (server). Built on the OC calculator (lib/oc-calc.ts) so an Invoice uses the
 * same discount / tax / extra-charge / round-off rules as the OC it came from.
 * Nothing here changes the OC calculator.
 */

import {
  computeOc,
  isOcRoundOffMode,
  isOcTaxType,
  round2,
  type OcCalc,
  type OcRoundOffMode,
  type OcTaxType,
} from './oc-calc'
import { isWholeNumberUom } from './grn-receipts'

export const INVOICE_NUMBER_MAX_LENGTH = 60
export const INVOICE_AUTO_PREFIX = 'INV'

export type InvoiceStatus = 'draft' | 'issued'
export type InvoiceCreationMode = 'full' | 'partial'
export type InvoiceNumberingMode = 'automatic' | 'manual'

export function normalizeInvoiceNumberingMode(v: unknown): InvoiceNumberingMode {
  return v === 'manual' ? 'manual' : 'automatic'
}

export function normalizeInvoiceCreationMode(v: unknown): InvoiceCreationMode {
  return v === 'partial' ? 'partial' : 'full'
}

/** Subset of an OC (orders row) the invoice maths reads. */
export interface InvoiceSourceOrder {
  id?: string
  order_number?: string | null
  state?: string | null
  currency?: string | null
  tax_type?: string | null
  discount_type?: string | null
  discount_value?: number | string | null
  packing_charges?: number | string | null
  packing_cgst_rate?: number | string | null
  packing_sgst_rate?: number | string | null
  packing_igst_rate?: number | string | null
  freight_charges?: number | string | null
  freight_cgst_rate?: number | string | null
  freight_sgst_rate?: number | string | null
  freight_igst_rate?: number | string | null
  round_off_mode?: string | null
  advance_amount?: number | string | null
  advance_pending?: boolean | null
  logistics_provider_name?: string | null
  insurance_scope?: string | null
  freight_scope?: string | null
  dispatch_location?: string | null
  transport_mode?: string | null
  line_items?: any[] | null
}

/** Invoice-specific logistics values. Carried from the OC, then editable per Invoice without touching the OC. */
export interface InvoiceDetails {
  transporterName: string
  /** Optional, typed by hand for this Invoice only. Never copied from the OC or Logistics Master. */
  transporterGstin: string
  /** Optional, typed by hand. */
  vehicleNumber: string
  /** Required to create an Invoice or save an amendment. */
  eWayBillNumber: string
  /** YYYY-MM-DD. Required to create an Invoice or save an amendment. */
  eWayBillDate: string
  /** Optional whole number, kept as text so a blank stays blank. */
  noOfBoxes: string
  transitInsurance: '' | 'customer' | 'vithram'
  freightResponsibility: '' | 'prepaid' | 'to_pay'
  dispatchLocation: string
  transportMode: string
  /** Optional, in kg, up to 2 decimals. Kept as text so a blank stays blank. */
  grossWeight: string
  /** YYYY-MM-DD, informational only. Required to create an Invoice or save an amendment. */
  paymentDate: string
  /** Advance already received for this Invoice, typed by hand (blank = 0). Kept as text. */
  advancePaid: string
}

const DETAIL_TEXT_MAX = 200

const cleanText = (v: unknown): string => String(v ?? '').trim().slice(0, DETAIL_TEXT_MAX)

/** Values saved on the OC's Logistics tab. Anything missing stays blank - no defaults are invented. */
export function defaultInvoiceDetails(order: InvoiceSourceOrder): InvoiceDetails {
  const insurance = order.insurance_scope === 'customer' || order.insurance_scope === 'vithram' ? order.insurance_scope : ''
  // Older OCs stored 'vithram' / 'customer' scope for freight, meaning Prepaid / To Pay.
  const freight =
    order.freight_scope === 'prepaid' || order.freight_scope === 'vithram'
      ? 'prepaid'
      : order.freight_scope === 'to_pay' || order.freight_scope === 'customer'
        ? 'to_pay'
        : ''
  return {
    transporterName: cleanText(order.logistics_provider_name),
    transporterGstin: '',
    vehicleNumber: '',
    eWayBillNumber: '',
    eWayBillDate: '',
    noOfBoxes: '',
    transitInsurance: insurance,
    freightResponsibility: freight,
    dispatchLocation: cleanText(order.dispatch_location),
    transportMode: cleanText(order.transport_mode),
    grossWeight: '',
    paymentDate: '',
    advancePaid: '0',
  }
}

/** Validates user-entered Invoice details; falls back to `fallback` when nothing usable was sent. */
export function sanitizeInvoiceDetails(raw: unknown, fallback: InvoiceDetails): InvoiceDetails {
  if (!raw || typeof raw !== 'object') return fallback
  const r = raw as Record<string, unknown>
  const date = String(r.eWayBillDate ?? '').trim()
  return {
    transporterName: cleanText(r.transporterName),
    transporterGstin: cleanText(r.transporterGstin),
    vehicleNumber: cleanText(r.vehicleNumber),
    eWayBillNumber: cleanText(r.eWayBillNumber),
    eWayBillDate: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '',
    noOfBoxes: String(r.noOfBoxes ?? '').trim().slice(0, 9),
    transitInsurance: r.transitInsurance === 'customer' || r.transitInsurance === 'vithram' ? r.transitInsurance : '',
    freightResponsibility:
      r.freightResponsibility === 'prepaid' || r.freightResponsibility === 'to_pay' ? r.freightResponsibility : '',
    dispatchLocation: cleanText(r.dispatchLocation),
    transportMode: cleanText(r.transportMode),
    grossWeight: String(r.grossWeight ?? '').trim().slice(0, 20),
    paymentDate: /^\d{4}-\d{2}-\d{2}$/.test(String(r.paymentDate ?? '').trim()) ? String(r.paymentDate).trim() : '',
    advancePaid: String(r.advancePaid ?? '').trim().slice(0, 20),
  }
}

/**
 * Reads details saved on an earlier draft / Invoice. Invoices created before the transport fields
 * existed simply do not have them, so each missing field falls back to blank (or the OC value).
 */
export function readStoredInvoiceDetails(raw: unknown, fallback: InvoiceDetails): InvoiceDetails {
  if (!raw || typeof raw !== 'object') return fallback
  const r = raw as Record<string, unknown>
  const merged: Record<string, unknown> = { ...fallback }
  for (const key of Object.keys(fallback)) {
    if (typeof r[key] === 'string') merged[key] = r[key]
  }
  return merged as unknown as InvoiceDetails
}

/** Returns the first problem with the transport fields, or ''. E Way Bill is mandatory only when `requireEway` is set. */
export function validateInvoiceDetails(details: InvoiceDetails, requireEway: boolean): string {
  if (requireEway) {
    const missingNumber = !details.eWayBillNumber.trim()
    const missingDate = !details.eWayBillDate.trim()
    if (missingNumber && missingDate) return 'E Way Bill Number and E Way Bill Date are required.'
    if (missingNumber) return 'E Way Bill Number is required.'
    if (missingDate) return 'E Way Bill Date is required.'
    if (!(details.paymentDate ?? '').trim()) return 'Payment Date is required.'
  }
  if (details.noOfBoxes.trim() !== '' && !/^\d+$/.test(details.noOfBoxes.trim())) {
    return 'No of Boxes must be a whole number.'
  }
  const grossWeight = (details.grossWeight ?? '').trim()
  if (grossWeight !== '' && !/^\d+(\.\d{1,2})?$/.test(grossWeight)) {
    return 'Gross Weight must be a number of 0 or more with at most 2 decimals (kg).'
  }
  return ''
}

/**
 * Packing / Freight Charges and the Round Off choice entered for ONE Invoice. Amounts and rates are kept
 * as text so "not entered" stays blank; blank is treated as zero in every calculation.
 */
export interface InvoicePricing {
  packingAmount: string
  packingCgstRate: string
  packingSgstRate: string
  packingIgstRate: string
  freightAmount: string
  freightCgstRate: string
  freightSgstRate: string
  freightIgstRate: string
  roundOffMode: OcRoundOffMode
}

const PRICING_TEXT_KEYS = [
  'packingAmount',
  'packingCgstRate',
  'packingSgstRate',
  'packingIgstRate',
  'freightAmount',
  'freightCgstRate',
  'freightSgstRate',
  'freightIgstRate',
] as const

const PRICING_LABELS: Record<(typeof PRICING_TEXT_KEYS)[number], string> = {
  packingAmount: 'Packing Charges',
  packingCgstRate: 'Packing CGST rate',
  packingSgstRate: 'Packing SGST rate',
  packingIgstRate: 'Packing IGST rate',
  freightAmount: 'Freight Charges',
  freightCgstRate: 'Freight CGST rate',
  freightSgstRate: 'Freight SGST rate',
  freightIgstRate: 'Freight IGST rate',
}

const pricingText = (v: unknown): string => String(v ?? '').trim().slice(0, 20)
const positiveText = (v: unknown): string => {
  const n = toNum(v)
  return n > 0 ? String(n) : ''
}

/**
 * Starting values for an Invoice. Charge tax rates and the Round Off choice come from the saved OC.
 * Charge AMOUNTS come from the OC only for the first Full Invoice (`carryAmounts`); every other
 * Invoice starts blank so a shipment never repeats the full OC charges by itself.
 */
export function defaultInvoicePricing(order: InvoiceSourceOrder, carryAmounts: boolean): InvoicePricing {
  return {
    packingAmount: carryAmounts ? positiveText(order.packing_charges) : '',
    packingCgstRate: positiveText(order.packing_cgst_rate),
    packingSgstRate: positiveText(order.packing_sgst_rate),
    packingIgstRate: positiveText(order.packing_igst_rate),
    freightAmount: carryAmounts ? positiveText(order.freight_charges) : '',
    freightCgstRate: positiveText(order.freight_cgst_rate),
    freightSgstRate: positiveText(order.freight_sgst_rate),
    freightIgstRate: positiveText(order.freight_igst_rate),
    roundOffMode: isOcRoundOffMode(order.round_off_mode) ? order.round_off_mode : 'none',
  }
}

export function sanitizeInvoicePricing(raw: unknown, fallback: InvoicePricing): InvoicePricing {
  if (!raw || typeof raw !== 'object') return fallback
  const r = raw as Record<string, unknown>
  const out: InvoicePricing = { ...fallback }
  for (const key of PRICING_TEXT_KEYS) out[key] = pricingText(r[key])
  out.roundOffMode = isOcRoundOffMode(r.roundOffMode) ? r.roundOffMode : fallback.roundOffMode
  return out
}

/** Pricing saved with an earlier draft / Invoice version; older Invoices fall back to their saved amounts. */
export function savedInvoicePricing(
  invoice: { invoice_details?: any; amounts?: any },
  order: InvoiceSourceOrder,
): InvoicePricing {
  const fallback = defaultInvoicePricing(order, false)
  const stored = invoice.invoice_details?.pricing
  if (stored && typeof stored === 'object') return sanitizeInvoicePricing(stored, fallback)
  const a = invoice.amounts
  if (a && typeof a === 'object') {
    return {
      packingAmount: positiveText(a.packingAmount),
      packingCgstRate: positiveText(a.packingCgstRate),
      packingSgstRate: positiveText(a.packingSgstRate),
      packingIgstRate: positiveText(a.packingIgstRate),
      freightAmount: positiveText(a.freightAmount),
      freightCgstRate: positiveText(a.freightCgstRate),
      freightSgstRate: positiveText(a.freightSgstRate),
      freightIgstRate: positiveText(a.freightIgstRate),
      roundOffMode: isOcRoundOffMode(a.roundOffMode) ? a.roundOffMode : fallback.roundOffMode,
    }
  }
  return fallback
}

/** Returns the first problem with the entered charges, or ''. Blank means "not entered" and is allowed. */
export function validateInvoicePricing(p: InvoicePricing): string {
  for (const key of PRICING_TEXT_KEYS) {
    const text = p[key].trim()
    if (text === '') continue
    const n = Number(text)
    if (!Number.isFinite(n) || n < 0) return `${PRICING_LABELS[key]} must be a number of 0 or more.`
  }
  return ''
}

/**
 * Advance Paid is typed for each Invoice (blank = 0) and never copied from the OC.
 * Returns the amount, or an error when it is not valid for this Grand Total.
 */
export function checkAdvancePaid(text: unknown, grandTotal: number): { advance: number; error: string } {
  const raw = String(text ?? '').trim()
  if (raw === '') return { advance: 0, error: '' }
  const n = Number(raw)
  if (!Number.isFinite(n)) return { advance: 0, error: 'Advance Paid must be a number.' }
  if (n < 0) return { advance: 0, error: 'Advance Paid cannot be negative.' }
  const advance = round2(n)
  const total = round2(grandTotal)
  if (advance > total) {
    return {
      advance,
      error: `Advance Paid (${advance.toFixed(2)}) is above the Invoice Grand Total (${total.toFixed(2)}). Reduce the advance or adjust the Invoice.`,
    }
  }
  return { advance, error: '' }
}

/** Amount Payable = Grand Total - Advance Paid. */
export function amountPayable(grandTotal: unknown, advancePaid: unknown): number {
  return round2(toNum(grandTotal) - toNum(advancePaid))
}

/** OC lines of type Component carry no serial numbers; every other line is a pump (product) line. */
export function isPumpLine(ocLine: any): boolean {
  return ocLine?.lineType !== 'component'
}

/** One Pump Sr No per pump: the count must equal the Invoice quantity and none may be blank. */
export function validateSerialNumbers(selected: InvoiceLineInput[], ocLines: any[]): string {
  for (const s of selected) {
    const li = ocLines[s.ocLineIndex]
    if (!isPumpLine(li)) continue
    const label = `Line ${s.ocLineIndex + 1}${li?.productCode ? ` (${li.productCode})` : ''}`
    if (!Number.isInteger(s.quantity)) {
      return `${label}: pump quantity must be a whole number to enter one Pump Sr No per pump.`
    }
    const serials = (s.serialNumbers ?? []).map((x) => String(x ?? '').trim())
    const entered = serials.filter(Boolean).length
    if (entered !== s.quantity || serials.length !== s.quantity) {
      return `${label}: ${s.quantity} Pump Sr No required (one per pump), ${entered} entered.`
    }
  }
  return ''
}

/** Outstanding = Invoice total - applied advance - recorded payment allocations. */
export function outstandingBalance(grandTotal: unknown, advanceApplied: unknown, paid: unknown): number {
  return Math.max(round2(toNum(grandTotal) - toNum(advanceApplied) - toNum(paid)), 0)
}

export interface InvoiceLineInput {
  ocLineIndex: number
  quantity: number
  /** Pump Sr No, one per pump. Pump (product) lines only. */
  serialNumbers?: string[]
}

export interface InvoiceLineSnapshot {
  ocLineIndex: number
  productCode: string
  description: string
  hsnCode: string
  uom: string
  rate: number
  orderedQty: number
  quantity: number
  cgstRate: number
  sgstRate: number
  igstRate: number
  comments: string
  serialNumbers?: string[]
  taxableAfterDiscount?: number
  discountShare?: number
  cgstAmount?: number
  sgstAmount?: number
  igstAmount?: number
  lineTotal?: number
}

export interface IssuedAmounts {
  discountAmount: number
  packingAmount: number
  freightAmount: number
}

export interface LineAvailability {
  ocLineIndex: number
  productCode: string
  description: string
  hsnCode: string
  uom: string
  rate: number
  orderedQty: number
  invoicedQty: number
  remainingQty: number
}

const toNum = (v: unknown): number => {
  const n = Number.parseFloat(String(v ?? ''))
  return Number.isFinite(n) ? n : 0
}

/** Quantities are compared in 1/1000 units so decimals never leave a 0.0000001 residue. */
export const roundQty = (n: number): number => Math.round((n + Number.EPSILON) * 1000) / 1000

export function ocLineDescription(li: any): string {
  return String(li?.description || li?.productDescription || li?.productName || '')
}

export function resolveTaxType(order: InvoiceSourceOrder): OcTaxType {
  if (isOcTaxType(order.tax_type)) return order.tax_type
  // Older OCs have no Tax Type; mirror the OC preview, which treats anything
  // outside Tamil Nadu as interstate.
  return String(order.state ?? '').trim().toLowerCase() !== 'tamil nadu' ? 'interstate' : 'within_state'
}

/** Per-line GST rates. Older OCs saved no rates, so the OC preview's default 18% is used. */
function lineRates(li: any, order: InvoiceSourceOrder, taxType: OcTaxType) {
  if (isOcTaxType(order.tax_type)) {
    return { cgstRate: toNum(li?.cgstRate), sgstRate: toNum(li?.sgstRate), igstRate: toNum(li?.igstRate) }
  }
  return taxType === 'interstate'
    ? { cgstRate: 0, sgstRate: 0, igstRate: 18 }
    : { cgstRate: 9, sgstRate: 9, igstRate: 0 }
}

/** Ordered / invoiced / remaining quantity for every line of the OC. */
export function buildLineAvailability(
  order: InvoiceSourceOrder,
  issuedInvoices: Array<{ lines?: any }>,
): LineAvailability[] {
  const invoiced = new Map<number, number>()
  for (const inv of issuedInvoices) {
    const lines = Array.isArray(inv.lines) ? inv.lines : []
    for (const l of lines) {
      const idx = Number(l?.ocLineIndex)
      if (!Number.isInteger(idx)) continue
      invoiced.set(idx, roundQty((invoiced.get(idx) ?? 0) + toNum(l?.quantity)))
    }
  }
  return (order.line_items ?? []).map((li, idx) => {
    const orderedQty = roundQty(toNum(li?.quantity))
    const invoicedQty = invoiced.get(idx) ?? 0
    return {
      ocLineIndex: idx,
      productCode: String(li?.productCode ?? ''),
      description: ocLineDescription(li),
      hsnCode: String(li?.hsnCode ?? ''),
      uom: String(li?.uom || 'Nos'),
      rate: toNum(li?.rate),
      orderedQty,
      invoicedQty,
      remainingQty: Math.max(roundQty(orderedQty - invoicedQty), 0),
    }
  })
}

export function totalRemaining(lines: LineAvailability[]): number {
  return roundQty(lines.reduce((s, l) => s + l.remainingQty, 0))
}

export function sumIssuedAmounts(issuedInvoices: Array<{ amounts?: any }>): IssuedAmounts {
  const out: IssuedAmounts = { discountAmount: 0, packingAmount: 0, freightAmount: 0 }
  for (const inv of issuedInvoices) {
    out.discountAmount = round2(out.discountAmount + toNum(inv.amounts?.discountAmount))
    out.packingAmount = round2(out.packingAmount + toNum(inv.amounts?.packingAmount))
    out.freightAmount = round2(out.freightAmount + toNum(inv.amounts?.freightAmount))
  }
  return out
}

export interface InvoiceComputation {
  calc: OcCalc
  lines: InvoiceLineSnapshot[]
  amounts: Record<string, unknown>
  isFinal: boolean
  /** Set when the OC discount cannot be applied to this Invoice's goods without going negative. Creation must be blocked. */
  discountError: string
}

/**
 * Prices an Invoice from the OC's saved records.
 *
 * - Lines use the OC's rate and GST rates; quantity is the Invoice quantity.
 * - A percentage discount applies at the same percentage. A fixed discount is
 *   shared out by this Invoice's value share of the OC, and the Invoice that
 *   clears the last remaining quantity takes whatever is left.
 * - Packing and Freight Charges are exactly what was entered for this Invoice
 *   (blank = 0). They are never prorated from the OC, never discounted, and
 *   are taxed separately with the entered charge rates.
 * - Round Off is applied last, to this Invoice's own total, using the choice in `pricing`.
 */
export function computeInvoice(
  order: InvoiceSourceOrder,
  selected: InvoiceLineInput[],
  availability: LineAvailability[],
  prior: IssuedAmounts,
  pricing: InvoicePricing,
): InvoiceComputation {
  const taxType = resolveTaxType(order)
  const ocLines = order.line_items ?? []

  const lines: InvoiceLineSnapshot[] = selected.map((s) => {
    const li = ocLines[s.ocLineIndex]
    const av = availability[s.ocLineIndex]
    return {
      ocLineIndex: s.ocLineIndex,
      productCode: String(li?.productCode ?? ''),
      description: ocLineDescription(li),
      hsnCode: String(li?.hsnCode ?? ''),
      uom: String(li?.uom || 'Nos'),
      rate: toNum(li?.rate),
      orderedQty: av?.orderedQty ?? 0,
      quantity: roundQty(s.quantity),
      ...lineRates(li, order, taxType),
      comments: String(li?.comments ?? ''),
      ...(isPumpLine(li) ? { serialNumbers: (s.serialNumbers ?? []).map((x) => String(x ?? '').trim()) } : {}),
    }
  })

  const ocSubtotal = round2(ocLines.reduce((sum, li) => sum + round2(toNum(li?.quantity) * toNum(li?.rate)), 0))
  const invoiceSubtotal = round2(lines.reduce((sum, l) => sum + round2(l.quantity * l.rate), 0))
  const share = ocSubtotal > 0 ? invoiceSubtotal / ocSubtotal : 0

  const consumed = new Map(selected.map((s) => [s.ocLineIndex, roundQty(s.quantity)]))
  const isFinal = availability.every(
    (a) => roundQty(a.remainingQty - (consumed.get(a.ocLineIndex) ?? 0)) <= 0,
  )

  const hasDiscount = order.discount_type === 'percentage' || order.discount_type === 'fixed'
  const ocDiscountAmount = hasDiscount
    ? order.discount_type === 'percentage'
      ? round2((ocSubtotal * toNum(order.discount_value)) / 100)
      : Math.min(round2(toNum(order.discount_value)), ocSubtotal)
    : 0

  const prorate = (ocAmount: number, alreadyIssued: number) =>
    isFinal ? Math.max(round2(ocAmount - alreadyIssued), 0) : round2(ocAmount * share)

  let discountType: string | null = null
  let discountValue: number | string = ''
  let discountError = ''
  if (hasDiscount && ocDiscountAmount > 0) {
    if (order.discount_type === 'percentage') {
      discountType = 'percentage'
      discountValue = toNum(order.discount_value)
      if (toNum(order.discount_value) > 100) {
        discountError = `The OC discount of ${toNum(order.discount_value)}% is above 100%, so the goods value would become negative. The Invoice cannot be created.`
      }
    } else {
      discountType = 'fixed'
      const fixedShare = prorate(ocDiscountAmount, prior.discountAmount)
      if (fixedShare > invoiceSubtotal + 0.005) {
        discountError = `This Invoice's share of the OC discount (${fixedShare.toFixed(2)}) is more than its goods value (${invoiceSubtotal.toFixed(2)}). Adjust the selected quantities; the OC discount is not changed.`
      }
      discountValue = Math.min(fixedShare, invoiceSubtotal)
    }
  }

  const calc = computeOc({
    lines: lines.map((l) => ({
      quantity: l.quantity,
      rate: l.rate,
      cgstRate: l.cgstRate,
      sgstRate: l.sgstRate,
      igstRate: l.igstRate,
    })),
    taxType,
    discountType,
    discountValue,
    packing: {
      amount: pricing.packingAmount,
      cgstRate: pricing.packingCgstRate,
      sgstRate: pricing.packingSgstRate,
      igstRate: pricing.packingIgstRate,
    },
    freight: {
      amount: pricing.freightAmount,
      cgstRate: pricing.freightCgstRate,
      sgstRate: pricing.freightSgstRate,
      igstRate: pricing.freightIgstRate,
    },
    roundOffMode: pricing.roundOffMode,
    currency: order.currency,
  })

  const pricedLines = lines.map((l, i) => ({
    ...l,
    discountShare: calc.lines[i].discountShare,
    taxableAfterDiscount: calc.lines[i].taxableAfterDiscount,
    cgstAmount: calc.lines[i].cgstAmount,
    sgstAmount: calc.lines[i].sgstAmount,
    igstAmount: calc.lines[i].igstAmount,
    lineTotal: calc.lines[i].total,
  }))

  const amounts = {
    taxType,
    interstate: calc.interstate,
    discountType: hasDiscount ? order.discount_type : null,
    discountValue: hasDiscount ? toNum(order.discount_value) : null,
    discountAmount: calc.discountAmount,
    subtotal: calc.subtotal,
    taxableAfterDiscount: calc.taxableAfterDiscount,
    packingAmount: calc.packing.amount,
    packingCgstRate: calc.packing.cgstRate,
    packingSgstRate: calc.packing.sgstRate,
    packingIgstRate: calc.packing.igstRate,
    packingCgstAmount: calc.packing.cgstAmount,
    packingSgstAmount: calc.packing.sgstAmount,
    packingIgstAmount: calc.packing.igstAmount,
    packingTotal: calc.packing.total,
    freightAmount: calc.freight.amount,
    freightCgstRate: calc.freight.cgstRate,
    freightSgstRate: calc.freight.sgstRate,
    freightIgstRate: calc.freight.igstRate,
    freightCgstAmount: calc.freight.cgstAmount,
    freightSgstAmount: calc.freight.sgstAmount,
    freightIgstAmount: calc.freight.igstAmount,
    freightTotal: calc.freight.total,
    totalTaxable: calc.totalTaxable,
    cgstTotal: calc.cgstTotal,
    sgstTotal: calc.sgstTotal,
    igstTotal: calc.igstTotal,
    totalTax: calc.totalTax,
    grandTotalBeforeRoundOff: calc.grandTotalBeforeRoundOff,
    roundOffMode: calc.roundOffMode,
    roundOffAdjustment: calc.roundOffAdjustment,
    grandTotal: calc.grandTotal,
    words: calc.words,
  }

  return { calc, lines: pricedLines, amounts, isFinal, discountError }
}

/** Validates selected lines against the remaining balance. Returns '' when fine. */
export function validateInvoiceLines(
  selected: InvoiceLineInput[],
  availability: LineAvailability[],
): string {
  if (selected.length === 0) return 'Select at least one line with a quantity to invoice.'
  const seen = new Set<number>()
  for (const s of selected) {
    const av = availability[s.ocLineIndex]
    if (!av || !Number.isInteger(s.ocLineIndex)) return 'A selected line no longer exists on the OC.'
    if (seen.has(s.ocLineIndex)) return `Line ${s.ocLineIndex + 1} is selected more than once.`
    seen.add(s.ocLineIndex)
    if (!Number.isFinite(s.quantity) || s.quantity <= 0) {
      return `Line ${s.ocLineIndex + 1}: enter a quantity greater than 0.`
    }
    if (isWholeNumberUom(av.uom) && !Number.isInteger(s.quantity)) {
      return `Line ${s.ocLineIndex + 1}: quantity must be a whole number for UOM ${av.uom}.`
    }
    if (Number(s.quantity.toFixed(3)) !== s.quantity) {
      return `Line ${s.ocLineIndex + 1}: quantity allows at most 3 decimal places.`
    }
    if (roundQty(s.quantity) > av.remainingQty) {
      return `Line ${s.ocLineIndex + 1}: quantity ${s.quantity} exceeds the remaining quantity ${av.remainingQty}.`
    }
  }
  return ''
}
