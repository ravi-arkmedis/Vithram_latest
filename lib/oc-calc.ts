/**
 * Order Creation (OC) maths: OC-level discount, Tax Type (CGST+SGST / IGST),
 * Extra Charges (Packing / Freight) and Grand Total round-off.
 *
 * One implementation shared by the OC form, the OC preview/PDF and the
 * /api/orders route so what the user sees, what is saved and what is
 * printed always agree. The Sales Quotation calculator is not touched.
 */

import { amountToIndianWords } from './amount-in-words'
import { validateDiscount } from './sales-quotation-calc'

export const OC_TAX_TYPES = ['within_state', 'interstate'] as const
export type OcTaxType = (typeof OC_TAX_TYPES)[number]

export const OC_DISCOUNT_TYPES = ['percentage', 'fixed'] as const
export type OcDiscountType = (typeof OC_DISCOUNT_TYPES)[number]

export const OC_ROUND_OFF_MODES = ['none', 'down', 'up'] as const
export type OcRoundOffMode = (typeof OC_ROUND_OFF_MODES)[number]

export const OC_TAX_TYPE_LABELS: Record<OcTaxType, string> = {
  within_state: 'Within State (CGST + SGST)',
  interstate: 'Interstate (IGST)',
}

export const OC_ROUND_OFF_LABELS: Record<OcRoundOffMode, string> = {
  none: 'No Round Off',
  down: 'Round Down',
  up: 'Round Up',
}

type Str = string | number | null | undefined

export interface OcCalcLine {
  quantity?: Str
  rate?: Str
  cgstRate?: Str
  sgstRate?: Str
  igstRate?: Str
}

export interface OcChargeInput {
  amount?: Str
  cgstRate?: Str
  sgstRate?: Str
  igstRate?: Str
}

export interface OcCalcInput {
  lines: OcCalcLine[]
  taxType: Str
  discountType?: Str
  discountValue?: Str
  packing?: OcChargeInput
  freight?: OcChargeInput
  roundOffMode?: Str
  currency?: Str
}

export interface OcLineResult {
  /** quantity x rate, before the OC discount */
  value: number
  /** this line's proportional share of the OC discount */
  discountShare: number
  /** value - discountShare: the amount GST is charged on */
  taxableAfterDiscount: number
  cgstAmount: number
  sgstAmount: number
  igstAmount: number
  total: number
}

export interface OcChargeResult {
  amount: number
  cgstRate: number
  sgstRate: number
  igstRate: number
  cgstAmount: number
  sgstAmount: number
  igstAmount: number
  /** amount + its tax */
  total: number
}

export interface OcCalc {
  interstate: boolean
  lines: OcLineResult[]
  subtotal: number
  discountError: string
  discountAmount: number
  taxableAfterDiscount: number
  packing: OcChargeResult
  freight: OcChargeResult
  extraChargesAmount: number
  /** Product/Component taxable after discount + Packing + Freight */
  totalTaxable: number
  cgstTotal: number
  sgstTotal: number
  igstTotal: number
  totalTax: number
  grandTotalBeforeRoundOff: number
  /** Effective mode: always 'none' for non-INR orders */
  roundOffMode: OcRoundOffMode
  roundOffAdjustment: number
  grandTotal: number
  words: { total: string; cgst: string; sgst: string; igst: string }
}

function num(v: Str): number {
  const n = Number.parseFloat(String(v ?? ''))
  return Number.isFinite(n) ? n : 0
}

function blank(v: Str): boolean {
  return String(v ?? '').trim() === ''
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

export function isOcTaxType(v: unknown): v is OcTaxType {
  return v === 'within_state' || v === 'interstate'
}

export function isOcRoundOffMode(v: unknown): v is OcRoundOffMode {
  return v === 'none' || v === 'down' || v === 'up'
}

export function isInrCurrency(currency: Str): boolean {
  const c = String(currency ?? '').trim().toUpperCase()
  return c === '' || c === 'INR'
}

/**
 * Whole-rupee adjustment for an unrounded total. Works in paise so a total
 * such as 10000.40 never picks up floating point noise.
 * Round Down -> -0.40, Round Up -> +0.60, whole-rupee total -> 0.
 */
export function roundOffAdjustment(total: number, mode: OcRoundOffMode): number {
  const paise = Math.round(total * 100)
  const remainder = ((paise % 100) + 100) % 100
  if (mode === 'down') return -remainder / 100
  if (mode === 'up') return remainder > 0 ? (100 - remainder) / 100 : 0
  return 0
}

function computeCharge(c: OcChargeInput | undefined, interstate: boolean): OcChargeResult {
  const amount = Math.max(round2(num(c?.amount)), 0)
  const cgstRate = Math.max(num(c?.cgstRate), 0)
  const sgstRate = Math.max(num(c?.sgstRate), 0)
  const igstRate = Math.max(num(c?.igstRate), 0)
  const cgstAmount = interstate ? 0 : round2((amount * cgstRate) / 100)
  const sgstAmount = interstate ? 0 : round2((amount * sgstRate) / 100)
  const igstAmount = interstate ? round2((amount * igstRate) / 100) : 0
  return {
    amount,
    cgstRate,
    sgstRate,
    igstRate,
    cgstAmount,
    sgstAmount,
    igstAmount,
    total: round2(amount + cgstAmount + sgstAmount + igstAmount),
  }
}

export function computeOc(input: OcCalcInput): OcCalc {
  const interstate = input.taxType === 'interstate'

  const values = input.lines.map((l) => round2(num(l.quantity) * num(l.rate)))
  const subtotal = round2(values.reduce((s, v) => s + v, 0))

  const discountError = validateDiscount(
    blank(input.discountType) ? '' : String(input.discountType),
    blank(input.discountValue) ? '' : String(input.discountValue),
    subtotal,
  )
  let discountAmount = 0
  if (!discountError && (input.discountType === 'percentage' || input.discountType === 'fixed')) {
    const v = num(input.discountValue)
    discountAmount = input.discountType === 'percentage' ? (subtotal * v) / 100 : v
    discountAmount = Math.min(Math.max(round2(discountAmount), 0), subtotal)
  }

  // Share the discount across lines in proportion to their value. Shares are
  // rounded to paise and the last valued line absorbs the remainder so the
  // shares always add up to exactly the OC discount.
  const shares = values.map((v) => (subtotal > 0 ? round2((discountAmount * v) / subtotal) : 0))
  if (discountAmount > 0 && subtotal > 0) {
    let lastIdx = -1
    values.forEach((v, i) => {
      if (v > 0) lastIdx = i
    })
    if (lastIdx >= 0) {
      const others = shares.reduce((s, x, i) => (i === lastIdx ? s : s + x), 0)
      shares[lastIdx] = round2(discountAmount - others)
    }
  }

  const lines: OcLineResult[] = input.lines.map((l, i) => {
    const value = values[i]
    const discountShare = shares[i]
    const taxableAfterDiscount = round2(value - discountShare)
    const cgstAmount = interstate ? 0 : round2((taxableAfterDiscount * num(l.cgstRate)) / 100)
    const sgstAmount = interstate ? 0 : round2((taxableAfterDiscount * num(l.sgstRate)) / 100)
    const igstAmount = interstate ? round2((taxableAfterDiscount * num(l.igstRate)) / 100) : 0
    return {
      value,
      discountShare,
      taxableAfterDiscount,
      cgstAmount,
      sgstAmount,
      igstAmount,
      total: round2(taxableAfterDiscount + cgstAmount + sgstAmount + igstAmount),
    }
  })

  // Extra Charges sit outside the lines and never receive the discount.
  const packing = computeCharge(input.packing, interstate)
  const freight = computeCharge(input.freight, interstate)
  const extraChargesAmount = round2(packing.amount + freight.amount)

  const taxableAfterDiscount = round2(subtotal - discountAmount)
  const totalTaxable = round2(taxableAfterDiscount + extraChargesAmount)

  const cgstTotal = round2(lines.reduce((s, r) => s + r.cgstAmount, 0) + packing.cgstAmount + freight.cgstAmount)
  const sgstTotal = round2(lines.reduce((s, r) => s + r.sgstAmount, 0) + packing.sgstAmount + freight.sgstAmount)
  const igstTotal = round2(lines.reduce((s, r) => s + r.igstAmount, 0) + packing.igstAmount + freight.igstAmount)
  const totalTax = round2(cgstTotal + sgstTotal + igstTotal)

  const grandTotalBeforeRoundOff = round2(totalTaxable + totalTax)
  const requestedMode: OcRoundOffMode = isOcRoundOffMode(input.roundOffMode) ? input.roundOffMode : 'none'
  const roundOffMode: OcRoundOffMode = isInrCurrency(input.currency) ? requestedMode : 'none'
  const adjustment = roundOffAdjustment(grandTotalBeforeRoundOff, roundOffMode)
  const grandTotal = round2(grandTotalBeforeRoundOff + adjustment)

  return {
    interstate,
    lines,
    subtotal,
    discountError,
    discountAmount,
    taxableAfterDiscount,
    packing,
    freight,
    extraChargesAmount,
    totalTaxable,
    cgstTotal,
    sgstTotal,
    igstTotal,
    totalTax,
    grandTotalBeforeRoundOff,
    roundOffMode,
    roundOffAdjustment: adjustment,
    grandTotal,
    words: {
      total: amountToIndianWords(grandTotal),
      cgst: interstate ? '' : amountToIndianWords(cgstTotal),
      sgst: interstate ? '' : amountToIndianWords(sgstTotal),
      igst: interstate ? amountToIndianWords(igstTotal) : '',
    },
  }
}

/** Returns the first problem with the OC's discount, rates and charges, or ''. */
export function validateOcAmounts(input: OcCalcInput): string {
  const rateFields = ['cgstRate', 'sgstRate', 'igstRate'] as const
  const rateLabels = { cgstRate: 'CGST', sgstRate: 'SGST', igstRate: 'IGST' } as const

  for (let i = 0; i < input.lines.length; i++) {
    const l = input.lines[i]
    for (const f of rateFields) {
      if (blank(l[f])) continue
      const r = Number(String(l[f]).trim())
      if (!Number.isFinite(r) || r < 0) return `Line ${i + 1}: ${rateLabels[f]} rate cannot be negative.`
    }
  }

  for (const [label, charge] of [
    ['Packing', input.packing],
    ['Freight', input.freight],
  ] as const) {
    if (!charge) continue
    if (!blank(charge.amount)) {
      const a = Number(String(charge.amount).trim())
      if (!Number.isFinite(a) || a < 0) return `${label} Charges must be a number of 0 or more.`
    }
    for (const f of rateFields) {
      if (blank(charge[f])) continue
      const r = Number(String(charge[f]).trim())
      if (!Number.isFinite(r) || r < 0) return `${label} ${rateLabels[f]} rate cannot be negative.`
    }
  }

  return computeOc(input).discountError
}
