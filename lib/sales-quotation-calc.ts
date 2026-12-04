/**
 * Shared Sales Quotation maths + validation for line items, the
 * quotation-level discount and the Tax Type (CGST+SGST / IGST).
 *
 * Used by the quotation sheet, the regular form, the Excel export and the
 * API routes, so what the user sees, what is exported and what the server
 * stores always agree.
 *
 * A quotation with no `tax_type` is a "legacy" quotation: it is calculated
 * exactly as it always was (per-line CGST + SGST, manual IGST total).
 */

import { amountToIndianWords } from './amount-in-words'

export const LINE_TYPES = ['product', 'component'] as const
export type LineType = (typeof LINE_TYPES)[number]

export const TAX_TYPES = ['within_state', 'interstate'] as const
export type TaxType = (typeof TAX_TYPES)[number]

export const DISCOUNT_TYPES = ['percentage', 'fixed'] as const
export type DiscountType = (typeof DISCOUNT_TYPES)[number]

export const LINE_TYPE_LABELS: Record<LineType, string> = {
  product: 'Product',
  component: 'Component',
}

export const TAX_TYPE_LABELS: Record<TaxType, string> = {
  within_state: 'Within State (CGST + SGST)',
  interstate: 'Interstate (IGST)',
}

export const DISCOUNT_TYPE_LABELS: Record<DiscountType, string> = {
  percentage: 'Percentage',
  fixed: 'Fixed Amount',
}

export const SQ_ROUND_OFF_MODES = ['none', 'down', 'up'] as const
export type SqRoundOffMode = (typeof SQ_ROUND_OFF_MODES)[number]

export const SQ_ROUND_OFF_LABELS: Record<SqRoundOffMode, string> = {
  none: 'No Round Off',
  down: 'Round Down',
  up: 'Round Up',
}

type Str = string | null | undefined

export interface CalcRow {
  line_type?: Str
  master_id?: Str
  item_id?: Str
  description?: Str
  hsn_code?: Str
  delivery_date?: Str
  quantity?: Str
  unit?: Str
  rate?: Str
  cgst_rate?: Str
  sgst_rate?: Str
  igst_rate?: Str
  comments?: Str
}

export interface CalcInput {
  rows: CalcRow[]
  tax_type?: Str
  discount_type?: Str
  discount_value?: Str
  igst_total?: Str
  cess_total?: Str
  packing_charges?: Str
  packing_gst_rate?: Str
  freight_charges?: Str
  freight_gst_rate?: Str
  /** 'none' | 'down' | 'up' - only applied to structured (INR) quotations */
  round_off_mode?: Str
}

export interface ChargeResult {
  amount: number
  rate: number
  cgstAmount: number
  sgstAmount: number
  igstAmount: number
  /** amount + its tax */
  total: number
}

export interface QuotationWords {
  total: string
  cgst: string
  sgst: string
  igst: string
}

export interface CalcRowResult {
  /** quantity x rate, before the quotation discount */
  taxable: number
  /** this line's proportional share of the quotation discount */
  discountShare: number
  /** taxable - discountShare (the amount GST is charged on) */
  afterDiscount: number
  cgstAmount: number
  sgstAmount: number
  igstAmount: number
  total: number
}

export interface QuotationCalc {
  structured: boolean
  interstate: boolean
  rows: CalcRowResult[]
  itemCount: number
  subtotal: number
  discountAmount: number
  discountError: string
  taxableAfterDiscount: number
  packing: ChargeResult
  freight: ChargeResult
  /** Packing + Freight, before their tax */
  extraChargesAmount: number
  /** Product/Component taxable amount after discount + Extra Charges */
  totalTaxable: number
  /** Totals include the tax on Extra Charges */
  cgstTotal: number
  sgstTotal: number
  igstTotal: number
  cessTotal: number
  totalTax: number
  /** Total after discount, Extra Charges and tax - before any round-off */
  grandTotalBeforeRoundOff: number
  roundOffMode: SqRoundOffMode
  /** Signed: negative for Round Down, positive for Round Up */
  roundOffAdjustment: number
  /** grandTotalBeforeRoundOff + roundOffAdjustment */
  grandTotal: number
  /** Auto-generated amount in words (empty for legacy quotations) */
  words: QuotationWords
}

export function num(v: Str): number {
  const n = Number.parseFloat(String(v ?? ''))
  return Number.isFinite(n) ? n : 0
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

export function normalizeSqRoundOffMode(v: unknown): SqRoundOffMode {
  return v === 'down' || v === 'up' ? v : 'none'
}

/**
 * Whole-rupee adjustment for an unrounded total, worked in paise so a total
 * such as 10000.40 never picks up floating point noise.
 * Round Down -> -0.40, Round Up -> +0.60, whole-rupee total -> 0.
 */
export function sqRoundOffAdjustment(total: number, mode: SqRoundOffMode): number {
  const paise = Math.round(total * 100)
  const remainder = ((paise % 100) + 100) % 100
  if (mode === 'down') return -remainder / 100
  if (mode === 'up') return remainder > 0 ? (100 - remainder) / 100 : 0
  return 0
}

function blank(v: Str): boolean {
  return String(v ?? '').trim() === ''
}

export function isStructuredTaxType(v: Str): v is TaxType {
  return v === 'within_state' || v === 'interstate'
}

export function isLineType(v: Str): v is LineType {
  return v === 'product' || v === 'component'
}

/** A row the user has not touched (ignores the Line Item Type alone). */
export function isBlankRow(row: CalcRow): boolean {
  return (
    blank(row.master_id) &&
    blank(row.item_id) &&
    blank(row.description) &&
    blank(row.hsn_code) &&
    blank(row.delivery_date) &&
    blank(row.quantity) &&
    blank(row.unit) &&
    blank(row.rate) &&
    blank(row.comments)
  )
}

/** Returns an error message, or '' when the discount is allowed. */
export function validateDiscount(type: Str, value: Str, subtotal: number): string {
  if (blank(type)) return ''
  if (type !== 'percentage' && type !== 'fixed') return 'Invalid discount type.'
  if (blank(value)) return ''
  const v = Number(String(value).trim())
  if (!Number.isFinite(v)) return 'Discount value must be a number.'
  if (v < 0) return 'Discount cannot be negative.'
  if (type === 'percentage' && v > 100) return 'Percentage discount cannot exceed 100%.'
  if (type === 'fixed' && v > subtotal + 0.005) {
    return 'Fixed discount cannot exceed the line-item subtotal.'
  }
  return ''
}

/**
 * Validates every line that has been filled in (untouched rows are skipped).
 * Each saved line needs a type, a selected master record, a positive
 * Quantity and a non-negative Rate. Returns the first error, or ''.
 */
export function validateLineRows(rows: CalcRow[]): string {
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    if (isBlankRow(row)) continue
    const n = i + 1
    if (!isLineType(row.line_type)) return `Line ${n}: select a Line Item Type.`
    if (blank(row.master_id)) {
      return `Line ${n}: select a ${row.line_type === 'product' ? 'Product' : 'Component'}.`
    }
    const qty = Number(String(row.quantity ?? '').trim())
    if (blank(row.quantity) || !Number.isFinite(qty) || qty <= 0) {
      return `Line ${n}: enter a Quantity greater than 0.`
    }
    const rate = Number(String(row.rate ?? '').trim())
    if (blank(row.rate) || !Number.isFinite(rate) || rate < 0) {
      return `Line ${n}: enter a Rate of 0 or more.`
    }
    for (const [key, label] of [
      ['cgst_rate', 'CGST'],
      ['sgst_rate', 'SGST'],
      ['igst_rate', 'IGST'],
    ] as const) {
      if (blank(row[key])) continue
      const r = Number(String(row[key]).trim())
      if (!Number.isFinite(r) || r < 0) return `Line ${n}: ${label} rate cannot be negative.`
    }
  }
  return ''
}

/** Blank Extra Charges are zero; anything entered must be a number of 0 or more. */
export function validateExtraCharges(input: CalcInput): string {
  for (const [key, label] of [
    ['packing_charges', 'Packing Charges'],
    ['packing_gst_rate', 'Packing GST rate'],
    ['freight_charges', 'Freight Charges'],
    ['freight_gst_rate', 'Freight GST rate'],
  ] as const) {
    if (blank(input[key])) continue
    const n = Number(String(input[key]).trim())
    if (!Number.isFinite(n) || n < 0) return `${label} must be a number of 0 or more.`
  }
  return ''
}

function computeCharge(amountRaw: Str, rateRaw: Str, structured: boolean, interstate: boolean): ChargeResult {
  const amount = structured ? Math.max(round2(num(amountRaw)), 0) : 0
  const rate = structured ? Math.max(num(rateRaw), 0) : 0
  // Within State splits the charge's single GST rate evenly into CGST + SGST.
  const cgstAmount = structured && !interstate ? round2((amount * rate) / 200) : 0
  const sgstAmount = structured && !interstate ? round2((amount * rate) / 200) : 0
  const igstAmount = structured && interstate ? round2((amount * rate) / 100) : 0
  return { amount, rate, cgstAmount, sgstAmount, igstAmount, total: amount + cgstAmount + sgstAmount + igstAmount }
}

export function computeQuotation(input: CalcInput): QuotationCalc {
  const structured = isStructuredTaxType(input.tax_type)
  const interstate = input.tax_type === 'interstate'

  const taxables = input.rows.map((r) => num(r.quantity) * num(r.rate))
  const subtotal = taxables.reduce((s, t) => s + t, 0)

  const discountError = validateDiscount(input.discount_type, input.discount_value, subtotal)
  let discountAmount = 0
  if (!discountError && (input.discount_type === 'percentage' || input.discount_type === 'fixed')) {
    const v = num(input.discount_value)
    discountAmount = input.discount_type === 'percentage' ? (subtotal * v) / 100 : v
    if (structured) discountAmount = round2(discountAmount)
    discountAmount = Math.min(Math.max(discountAmount, 0), subtotal)
  }

  const rows: CalcRowResult[] = input.rows.map((r, i) => {
    const taxable = taxables[i]
    // The discount is applied once, shared across lines in proportion to
    // their value, BEFORE any GST is calculated.
    const discountShare = subtotal > 0 ? (discountAmount * taxable) / subtotal : 0
    const afterDiscount = taxable - discountShare
    const fix = structured ? round2 : (n: number) => n
    const cgstAmount = interstate ? 0 : fix((afterDiscount * num(r.cgst_rate)) / 100)
    const sgstAmount = interstate ? 0 : fix((afterDiscount * num(r.sgst_rate)) / 100)
    const igstAmount = structured && interstate ? fix((afterDiscount * num(r.igst_rate)) / 100) : 0
    return {
      taxable,
      discountShare,
      afterDiscount,
      cgstAmount,
      sgstAmount,
      igstAmount,
      total: afterDiscount + cgstAmount + sgstAmount + igstAmount,
    }
  })

  // Extra Charges sit outside the line items and never receive the discount.
  const packing = computeCharge(input.packing_charges, input.packing_gst_rate, structured, interstate)
  const freight = computeCharge(input.freight_charges, input.freight_gst_rate, structured, interstate)
  const extraChargesAmount = packing.amount + freight.amount

  const cgstTotal = rows.reduce((s, r) => s + r.cgstAmount, 0) + packing.cgstAmount + freight.cgstAmount
  const sgstTotal = rows.reduce((s, r) => s + r.sgstAmount, 0) + packing.sgstAmount + freight.sgstAmount
  // Legacy quotations keep their manually entered IGST total.
  const igstTotal = structured
    ? rows.reduce((s, r) => s + r.igstAmount, 0) + packing.igstAmount + freight.igstAmount
    : num(input.igst_total)
  const cessTotal = num(input.cess_total)
  const taxableAfterDiscount = subtotal - discountAmount
  const totalTaxable = taxableAfterDiscount + extraChargesAmount
  const totalTax = cgstTotal + sgstTotal + igstTotal + cessTotal
  const grandTotalBeforeRoundOff = totalTaxable + totalTax
  // Round-off is worked out from the unrounded total only, after discount,
  // Extra Charges and tax. Legacy quotations are never rounded.
  const roundOffMode: SqRoundOffMode = structured ? normalizeSqRoundOffMode(input.round_off_mode) : 'none'
  const roundOffAdjustment = roundOffMode === 'none' ? 0 : sqRoundOffAdjustment(grandTotalBeforeRoundOff, roundOffMode)
  const grandTotal = roundOffMode === 'none' ? grandTotalBeforeRoundOff : round2(grandTotalBeforeRoundOff + roundOffAdjustment)

  const words: QuotationWords = structured
    ? {
        total: amountToIndianWords(grandTotal),
        cgst: interstate ? '' : amountToIndianWords(cgstTotal),
        sgst: interstate ? '' : amountToIndianWords(sgstTotal),
        igst: interstate ? amountToIndianWords(igstTotal) : '',
      }
    : { total: '', cgst: '', sgst: '', igst: '' }

  return {
    structured,
    interstate,
    rows,
    itemCount: input.rows.filter((r) => !isBlankRow(r)).length,
    subtotal,
    discountAmount,
    discountError,
    taxableAfterDiscount,
    packing,
    freight,
    extraChargesAmount,
    totalTaxable,
    cgstTotal,
    sgstTotal,
    igstTotal,
    cessTotal,
    totalTax,
    grandTotalBeforeRoundOff,
    roundOffMode,
    roundOffAdjustment,
    grandTotal,
    words,
  }
}

/** One message for the client to show before saving a new-style quotation. */
export function validateStructuredQuotation(input: CalcInput): string {
  const filled = input.rows.filter((r) => !isBlankRow(r))
  if (filled.length === 0) return 'Add at least one line item.'
  const lineError = validateLineRows(input.rows)
  if (lineError) return lineError
  const chargeError = validateExtraCharges(input)
  if (chargeError) return chargeError
  return computeQuotation(input).discountError
}

export type PreparedStructured =
  | { error: string }
  | {
      rows: Record<string, string>[]
      derived: Record<string, string>
      /** Kept apart from `derived` so the new columns are only written when needed */
      roundOff: { mode: SqRoundOffMode; before: string; adjustment: string }
    }

/**
 * Server-side: validates a new-style quotation body, normalises its rows to
 * the known fields, drops untouched rows and recomputes every derived value
 * (item count, discount amount, taxable amount, IGST total, total amount)
 * so stored figures can never disagree with the line items.
 */
export function prepareStructuredQuotation(
  body: Record<string, unknown>,
  rawRows: unknown[],
  rowFields: readonly string[],
): PreparedStructured {
  const rows = rawRows.map((row) => {
    const r = (row ?? {}) as Record<string, unknown>
    const out: Record<string, string> = {}
    for (const f of rowFields) out[f] = String(r[f] ?? '')
    return out
  })

  const input: CalcInput = {
    rows,
    tax_type: String(body.tax_type ?? ''),
    discount_type: String(body.discount_type ?? ''),
    discount_value: String(body.discount_value ?? ''),
    cess_total: String(body.cess_total ?? ''),
    packing_charges: String(body.packing_charges ?? ''),
    packing_gst_rate: String(body.packing_gst_rate ?? ''),
    freight_charges: String(body.freight_charges ?? ''),
    freight_gst_rate: String(body.freight_gst_rate ?? ''),
    round_off_mode: normalizeSqRoundOffMode(body.round_off_mode),
  }

  const error = validateStructuredQuotation(input)
  if (error) return { error }

  const keptRows = rows.filter((r) => !isBlankRow(r))
  const calc = computeQuotation({ ...input, rows: keptRows })
  const hasDiscountType = input.discount_type === 'percentage' || input.discount_type === 'fixed'

  return {
    rows: keptRows,
    derived: {
      tax_type: String(input.tax_type),
      discount_type: hasDiscountType ? String(input.discount_type) : '',
      discount_value: hasDiscountType ? String(input.discount_value ?? '').trim() : '',
      discount_amount: calc.discountAmount.toFixed(2),
      taxable_after_discount: calc.taxableAfterDiscount.toFixed(2),
      igst_total: calc.igstTotal.toFixed(2),
      no_of_items: String(calc.itemCount),
      total_amount: calc.grandTotal.toFixed(2),
      packing_charges: String(input.packing_charges ?? '').trim(),
      packing_gst_rate: String(input.packing_gst_rate ?? '').trim(),
      freight_charges: String(input.freight_charges ?? '').trim(),
      freight_gst_rate: String(input.freight_gst_rate ?? '').trim(),
      sq_amount_words: calc.words.total,
      cgst_words: calc.words.cgst,
      sgst_words: calc.words.sgst,
      igst_words: calc.words.igst,
    },
    roundOff: {
      mode: calc.roundOffMode,
      before: calc.grandTotalBeforeRoundOff.toFixed(2),
      adjustment: calc.roundOffAdjustment.toFixed(2),
    },
  }
}
