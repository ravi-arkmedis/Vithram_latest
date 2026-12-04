import { computeOc } from '@/lib/oc-calc'

export type OcOrder = Record<string, any>

export const LEGACY_GST_RATE = 18

export function money(n: number): string {
  return `₹ ${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function formatDate(value?: string | null): string {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function numberToIndianWords(amount: number): string {
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']
  const twoDigits = (n: number) =>
    n === 0 ? '' : n < 20 ? ones[n] : `${tens[Math.floor(n / 10)]}${n % 10 ? '-' + ones[n % 10] : ''}`
  const threeDigits = (n: number) => {
    const hundred = Math.floor(n / 100)
    const rest = n % 100
    return `${hundred ? ones[hundred] + ' Hundred' + (rest ? ' ' : '') : ''}${twoDigits(rest)}`
  }
  const whole = (n: number) => {
    if (n === 0) return 'Zero'
    const crore = Math.floor(n / 10000000)
    n %= 10000000
    const lakh = Math.floor(n / 100000)
    n %= 100000
    const thousand = Math.floor(n / 1000)
    n %= 1000
    const parts: string[] = []
    if (crore) parts.push(`${threeDigits(crore)} Crore`)
    if (lakh) parts.push(`${threeDigits(lakh)} Lakh`)
    if (thousand) parts.push(`${threeDigits(thousand)} Thousand`)
    if (n) parts.push(threeDigits(n))
    return parts.join(', ')
  }
  const rupees = Math.floor(amount)
  const paise = Math.round((amount - rupees) * 100)
  let result = `${whole(rupees)} Rupees`
  if (paise > 0) result += ` and ${whole(paise)} Paise`
  return `${result} Only`
}

/** Saved-tax-type OCs use the stored discount / GST / charges / round-off; older OCs return null. */
export function buildOcCalc(o: OcOrder) {
  if (!o.tax_type) return null
  return computeOc({
    lines: (o.line_items || []).map((li: any) => ({
      quantity: li.quantity,
      rate: li.rate,
      cgstRate: li.cgstRate,
      sgstRate: li.sgstRate,
      igstRate: li.igstRate,
    })),
    taxType: o.tax_type,
    discountType: o.discount_type,
    discountValue: o.discount_value,
    packing: {
      amount: o.packing_charges,
      cgstRate: o.packing_cgst_rate,
      sgstRate: o.packing_sgst_rate,
      igstRate: o.packing_igst_rate,
    },
    freight: {
      amount: o.freight_charges,
      cgstRate: o.freight_cgst_rate,
      sgstRate: o.freight_sgst_rate,
      igstRate: o.freight_igst_rate,
    },
    roundOffMode: o.round_off_mode,
    currency: o.currency,
  })
}

export function ocGrandTotal(o: OcOrder): number {
  const calc = buildOcCalc(o)
  if (calc) return calc.grandTotal
  return Number(o.total_order_value) || 0
}

export function stageLabel(stage?: string | null): string {
  if (!stage) return '—'
  return String(stage)
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

export const statusLabel = stageLabel

const norm = (v: unknown) => String(v ?? '').toLowerCase()

function valuesWhereKey(item: Record<string, any>, pattern: RegExp): string {
  return Object.entries(item)
    .filter(([k, v]) => pattern.test(k) && (typeof v === 'string' || typeof v === 'number'))
    .map(([, v]) => norm(v))
    .join(' ')
}

/** Searchable text of one OC version, split by the field it comes from. */
export function searchFields(o: OcOrder): Record<string, string> {
  const items = (Array.isArray(o.line_items) ? o.line_items : []) as Record<string, any>[]
  return {
    'OC Number': [o.order_number, o.customer_po_number, o.quotation_number, o.project_name].map(norm).join(' '),
    Customer: [o.customer_name, o.contact_person].map(norm).join(' '),
    Item: items.map((li) => valuesWhereKey(li, /name|product(?!.*(code|id))/i)).join(' '),
    'Item ID': items.map((li) => valuesWhereKey(li, /code|item_?id|itemid|sku/i)).join(' '),
    Description: items.map((li) => valuesWhereKey(li, /desc|comment|spec|remark/i)).join(' ') +
      ` ${norm(o.special_requirements)} ${norm(o.customer_specifications)}`,
  }
}

export function versionMatches(o: OcOrder, tokens: string[]): boolean {
  if (tokens.length === 0) return true
  const items = (Array.isArray(o.line_items) ? o.line_items : []) as Record<string, any>[]
  const everything =
    Object.values(searchFields(o)).join(' ') +
    ' ' +
    items.map((li) => valuesWhereKey(li, /./)).join(' ')
  return tokens.every((t) => everything.includes(t))
}

export function matchedFieldLabels(o: OcOrder, query: string): string[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return []
  return Object.entries(searchFields(o))
    .filter(([, text]) => text.includes(needle))
    .map(([label]) => label)
}

export function lineText(li: Record<string, any>): string {
  return String(li.description || li.productDescription || li.productName || '').trim()
}
