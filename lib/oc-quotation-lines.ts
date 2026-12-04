// Shared helpers for turning a saved Sales Quotation version into OC fields.
// Pure functions only — used by both the OC form (client) and the
// generate-order API route (server).

export interface QuotationRowInput {
  line_type?: string | null
  item_id?: string | null
  description?: string | null
  hsn_code?: string | null
  quantity?: string | null
  unit?: string | null
  rate?: string | null
  comments?: string | null
  delivery_date?: string | null
}

function num(v: unknown): number {
  const n = Number.parseFloat(String(v ?? ''))
  return Number.isFinite(n) ? n : 0
}

export interface OcLineFromQuotation {
  productCode: string
  productName: string
  productDescription: string
  hsnCode: string
  quantity: number
  uom: string
  rate: number
  totalValue: number
  lineType: 'product' | 'component'
  productKind: 'standard'
  quotedItemId: string
  quotationLineNo: number
  comments: string
}

/** Saved quotation rows -> OC line items. The quotation itself is never modified. */
export function quotationRowsToOcLines(rows: QuotationRowInput[]): OcLineFromQuotation[] {
  return rows
    .map((r, index) => ({ r, lineNo: index + 1 }))
    .filter(({ r }) => (r.description ?? '').trim() !== '' || num(r.quantity) > 0)
    .map(({ r, lineNo }) => ({
      productCode: r.item_id || '',
      productName: r.description || '',
      productDescription: r.description || '',
      hsnCode: r.hsn_code || '',
      quantity: num(r.quantity) || 1,
      uom: r.unit || 'Nos',
      rate: num(r.rate),
      totalValue: num(r.quantity) * num(r.rate),
      lineType: r.line_type === 'component' ? ('component' as const) : ('product' as const),
      productKind: 'standard' as const,
      quotedItemId: r.item_id || '',
      quotationLineNo: lineNo,
      comments: r.comments || '',
    }))
}

/** Normalises a saved quotation date to YYYY-MM-DD for <input type="date"> / DATE columns. */
export function toDateInputValue(value: string | null | undefined): string {
  const s = (value ?? '').trim()
  if (!s) return ''
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return ''
  return d.toISOString().slice(0, 10)
}
