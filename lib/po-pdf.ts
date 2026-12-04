'use client'

/**
 * Direct-download PDF of a SAVED purchase order version (no browser print dialog).
 * Uses the same html2canvas-pro + jsPDF stack as lib/download-pdf.ts, but renders one A4 page at a
 * time so the table heading repeats on every page when rows spill over.
 *
 * Every figure is read from the saved PO content that is passed in. Nothing is recalculated from
 * live master data, and tax is never added again at print time: each row's tax is its own saved
 * GST % applied to its own taxable amount.
 */

import { VITHRAM_COMPANY } from '@/lib/constants/vithram-company'
import { formatPoFactoryDestination } from '@/lib/constants/po-factory-destination'

export interface PoPdfInput {
  /** Saved PO content for the exact version being printed (a snapshot, the PO, or an amendment draft). */
  content: Record<string, any>
  poNumber: string
  amendmentNo: number
  /** True for Draft and Amendment Draft output; shows the red DRAFT watermark. */
  isDraft: boolean
}

type Supply = 'Within State' | 'Interstate' | ''

interface PdfRow {
  kind: 'item' | 'charge'
  sno: string
  name: string
  code: string
  hsn: string
  qty: string
  rate: string
  taxable: number
  pct: number
  tax: number
  total: number
}

const PAGE_W = 794
const PAGE_H = 1123
const PAD_X = 28
const PAD_Y = 24
const PAGE_NO_RESERVE = 16

// ── Formatting helpers ───────────────────────────────────────────────────────

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, ch => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>
  )[ch])
const multiline = (v: unknown) => esc(v).replace(/\r?\n/g, '<br/>')
const money = (n: number) =>
  (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const rs = (n: number) => `\u20B9${money(n)}`
const fmtPct = (n: number) => String(Number(n.toFixed(2)))
const fmtQty = (n: unknown) =>
  (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 3 })
const fmtDate = (v: unknown) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ''))
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '-'
}

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
  'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
]
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']

function below100(n: number): string {
  if (n < 20) return ONES[n]
  return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : '')
}
function below1000(n: number): string {
  const h = Math.floor(n / 100)
  const r = n % 100
  return [h ? `${ONES[h]} Hundred` : '', r ? below100(r) : ''].filter(Boolean).join(' ')
}
function intWords(n: number): string {
  if (n === 0) return 'Zero'
  const parts: string[] = []
  const crore = Math.floor(n / 1e7)
  const lakh = Math.floor(n / 1e5) % 100
  const thousand = Math.floor(n / 1e3) % 100
  const rest = n % 1000
  if (crore) parts.push(`${intWords(crore)} Crore`)
  if (lakh) parts.push(`${below100(lakh)} Lakh`)
  if (thousand) parts.push(`${below100(thousand)} Thousand`)
  if (rest) parts.push(below1000(rest))
  return parts.join(', ')
}
export function amountInWords(amount: number): string {
  const paise = Math.round((Number(amount) || 0) * 100)
  return `${intWords(Math.floor(paise / 100))} Rupees and ${intWords(paise % 100)} Paise Only`
}

// ── Model ────────────────────────────────────────────────────────────────────

function formatAddress(a: any): string {
  if (!a || typeof a !== 'object') return ''
  const cityLine = [a.city, a.state, a.pincode].filter(Boolean).join(', ')
  return [a.address_line1, a.address_line2, cityLine, a.country].filter(Boolean).join('\n')
}

function readCharges(c: Record<string, any>) {
  if (Array.isArray(c.extra_charges)) {
    return c.extra_charges
      .map((r: any) => ({
        name: String(r?.name ?? '').trim(),
        amount: Number(r?.amount) || 0,
        gst_pct: Number(r?.gst_pct) || 0,
      }))
      .filter((r: any) => r.name || r.amount > 0)
  }
  // Older POs saved fixed Freight / Other Charges amounts with no GST.
  const legacy: { name: string; amount: number; gst_pct: number }[] = []
  if (Number(c.freight) > 0) legacy.push({ name: 'Freight', amount: Number(c.freight), gst_pct: 0 })
  if (Number(c.other_charges) > 0) legacy.push({ name: 'Other Charges', amount: Number(c.other_charges), gst_pct: 0 })
  return legacy
}

function buildModel(input: PoPdfInput) {
  const c = input.content
  const supply: Supply = c.supply_type === 'Within State' || c.supply_type === 'Interstate' ? c.supply_type : ''

  const itemRows: PdfRow[] = (Array.isArray(c.line_items) ? c.line_items : [])
    .filter((l: any) => l && String(l.item_code ?? '').trim() !== '')
    .map((l: any, i: number) => {
      const taxable = Number.isFinite(Number(l.amount))
        ? Number(l.amount)
        : (Number(l.po_qty) || 0) * (Number(l.rate) || 0)
      const pct = Number(l.tax_pct) || 0
      const tax = (taxable * pct) / 100
      return {
        kind: 'item' as const,
        sno: String(i + 1),
        name: String(l.item_description || l.item_code || ''),
        code: String(l.item_code ?? ''),
        hsn: String(l.hsn_code ?? ''),
        qty: `${fmtQty(l.po_qty)}${l.uom ? ` ${l.uom}` : ''}`,
        rate: rs(Number(l.rate) || 0),
        taxable,
        pct,
        tax,
        total: taxable + tax,
      }
    })

  const chargeRows: PdfRow[] = readCharges(c).map((ch: any) => {
    const tax = (ch.amount * ch.gst_pct) / 100
    return {
      kind: 'charge' as const,
      sno: '',
      name: ch.name || 'Extra Charge',
      code: '',
      hsn: '',
      qty: '',
      rate: '',
      taxable: ch.amount,
      pct: ch.gst_pct,
      tax,
      total: ch.amount + tax,
    }
  })

  const rows = [...itemRows, ...chargeRows]
  const beforeTax = rows.reduce((s, r) => s + r.taxable, 0)
  const totalTax = rows.reduce((s, r) => s + r.tax, 0)
  const savedGrand = c.total_po_amount == null || c.total_po_amount === '' ? NaN : Number(c.total_po_amount)
  const grandTotal = Number.isFinite(savedGrand) && savedGrand > 0 ? savedGrand : beforeTax + totalTax

  const advancePct = Number(c.advance_payment_pct) || 0
  const savedAdvance = Number(c.advance_amount) || 0
  const advanceAmount = savedAdvance > 0 ? savedAdvance : (grandTotal * advancePct) / 100

  return {
    c,
    supply,
    rows,
    itemCount: itemRows.length,
    beforeTax,
    totalTax,
    grandTotal,
    advancePct,
    advanceAmount,
    showAdvance: advancePct > 0 || savedAdvance > 0,
  }
}

type Model = ReturnType<typeof buildModel>

// ── HTML builders ────────────────────────────────────────────────────────────

const CSS = `
.popdf-page{position:relative;width:${PAGE_W}px;height:${PAGE_H}px;padding:${PAD_Y}px ${PAD_X}px;background:#fff;overflow:hidden;font-family:Arial,Helvetica,'Segoe UI','Noto Sans',sans-serif;font-size:10px;line-height:1.35;color:#111}
.popdf-page *{box-sizing:border-box}
.popdf-probe{height:auto;overflow:visible}
.popdf-head{padding-bottom:8px}
.popdf-title{text-align:right;padding-bottom:8px}
.popdf-title .t{font-size:20px;font-weight:700;line-height:1.2}
.popdf-title .n{font-size:15px;font-weight:700;line-height:1.3}
.popdf-box{width:100%;border-collapse:collapse;table-layout:fixed;border:1px solid #444}
.popdf-box td{vertical-align:top;padding:5px 6px;border:1px solid #444}
.popdf-box .h{font-weight:700;display:block;margin-bottom:2px}
.popdf-sec{text-align:center;font-weight:700;font-size:11px;padding:6px 0 4px}
.popdf-kv td{padding:3px 6px}
.popdf-kv td.k{font-weight:700;width:12%;background:#f3f4f6}
.popdf-kv td.v{width:21.33%}
.popdf-items{width:100%;border-collapse:collapse;table-layout:fixed;border:1px solid #444}
.popdf-items th,.popdf-items td{border:1px solid #444;padding:3px 4px;vertical-align:top;font-size:9px;overflow:hidden}
.popdf-items th{background:#f3f4f6;font-weight:700;text-align:center;vertical-align:middle}
.popdf-items td.r{text-align:right;white-space:nowrap}
.popdf-items td.c{text-align:center}
.popdf-items .code{display:block;font-size:8.5px;color:#444}
.popdf-items .nm{display:block;font-weight:700}
.popdf-foot{padding-top:10px}
.popdf-cols{display:flex;gap:12px;align-items:flex-start}
.popdf-words{flex:1;border:1px solid #444;padding:6px 8px}
.popdf-words .h{font-weight:700;display:block;margin-bottom:2px}
.popdf-tot{width:270px;border-collapse:collapse;border:1px solid #444}
.popdf-tot td{padding:3px 8px;border:1px solid #444}
.popdf-tot td.v{text-align:right;white-space:nowrap;width:46%}
.popdf-tot tr.g td{font-weight:700;font-size:11px;background:#f3f4f6}
.popdf-note{border:1px solid #444;padding:6px 8px;margin-top:8px}
.popdf-note .h{font-weight:700;display:block;margin-bottom:2px}
.popdf-sign{margin-top:18px;margin-left:auto;width:230px;border:1px solid #444;height:92px;padding:5px 8px;display:flex;flex-direction:column;justify-content:space-between;text-align:right}
.popdf-sign .co{font-weight:700}
.popdf-pgno{position:absolute;right:${PAD_X}px;bottom:10px;font-size:9px;color:#6b7280}
.popdf-wm{position:absolute;left:0;right:0;top:420px;text-align:center;font-size:130px;font-weight:700;letter-spacing:6px;color:rgba(220,38,38,0.2);transform:rotate(-35deg);pointer-events:none}
`

function colWidths(supply: Supply): number[] {
  // Widths sum to PAGE_W - 2 * PAD_X = 738.
  return supply === 'Within State'
    ? [22, 214, 52, 58, 62, 70, 32, 60, 32, 60, 76]
    : [22, 292, 52, 58, 62, 70, 36, 70, 76]
}

function theadHtml(supply: Supply): string {
  const taxLabel = supply === 'Within State' ? ['CGST', 'SGST'] : [supply === 'Interstate' ? 'IGST' : 'GST']
  const group = taxLabel.map(l => `<th colspan="2">${l}</th>`).join('')
  const sub = taxLabel.map(() => '<th>Rate</th><th>Amount</th>').join('')
  return `<thead>
    <tr>
      <th rowspan="2">#</th><th rowspan="2" style="text-align:left">Description</th><th rowspan="2">HSN Code</th>
      <th rowspan="2">Quantity</th><th rowspan="2">Rate</th><th rowspan="2">Taxable Amount</th>
      ${group}<th rowspan="2">Total Incl. Tax</th>
    </tr>
    <tr>${sub}</tr>
  </thead>`
}

function taxCells(r: PdfRow, supply: Supply): string {
  if (supply === 'Within State') {
    const cell = `<td class="r">${fmtPct(r.pct / 2)}%</td><td class="r">${rs(r.tax / 2)}</td>`
    return cell + cell
  }
  return `<td class="r">${fmtPct(r.pct)}%</td><td class="r">${rs(r.tax)}</td>`
}

function rowHtml(r: PdfRow, supply: Supply): string {
  const desc = r.kind === 'item'
    ? `<span class="nm">${esc(r.name)}</span><span class="code">Item Code: ${esc(r.code)}</span>`
    : `<span class="nm">${esc(r.name)}</span>`
  return `<tr>
    <td class="c">${esc(r.sno)}</td><td>${desc}</td><td class="c">${esc(r.hsn)}</td>
    <td class="r">${esc(r.qty)}</td><td class="r">${esc(r.rate)}</td><td class="r">${rs(r.taxable)}</td>
    ${taxCells(r, supply)}<td class="r">${rs(r.total)}</td>
  </tr>`
}

function tableHtml(m: Model, rowIdx: number[]): string {
  const cols = colWidths(m.supply).map(w => `<col style="width:${w}px"/>`).join('')
  const body = m.rows.length === 0
    ? `<tr><td colspan="${colWidths(m.supply).length}" style="text-align:center;color:#6b7280">No items</td></tr>`
    : rowIdx.map(i => rowHtml(m.rows[i], m.supply)).join('')
  return `<table class="popdf-items"><colgroup>${cols}</colgroup>${theadHtml(m.supply)}<tbody>${body}</tbody></table>`
}

function headHtml(input: PoPdfInput, m: Model): string {
  const c = m.c
  const supplierAddr = formatAddress(c.supplier_address)
  const shipping = String(c.delivery_location || formatPoFactoryDestination())
  const supplierName = `${esc(c.supplier_name)}${c.supplier_code ? ` (${esc(c.supplier_code)})` : ''}`
  return `<div class="popdf-head">
    <div class="popdf-title"><div class="t">Purchase Order</div><div class="n">${esc(input.poNumber)}</div></div>
    <table class="popdf-box"><tr>
      <td><span class="h">Name and Address of Buyer</span>${esc(VITHRAM_COMPANY.name)}<br/>${multiline(VITHRAM_COMPANY.address)}<br/>GSTIN: ${esc(VITHRAM_COMPANY.gstin)}</td>
      <td><span class="h">Name and Address of Supplier</span>${supplierName}${supplierAddr ? `<br/>${multiline(supplierAddr)}` : ''}${c.gst_no ? `<br/>GSTIN: ${esc(c.gst_no)}` : ''}</td>
      <td><span class="h">Shipping Details</span>${multiline(shipping)}</td>
    </tr></table>
    <div class="popdf-sec">PO Details</div>
    <table class="popdf-box popdf-kv">
      <tr>
        <td class="k">PO Number</td><td class="v">${esc(input.poNumber)}</td>
        <td class="k">PO Date</td><td class="v">${fmtDate(c.po_date)}</td>
        <td class="k">Delivery Date</td><td class="v">${fmtDate(c.expected_delivery_date)}</td>
      </tr>
      <tr>
        <td class="k">Amendment No.</td><td class="v">${input.amendmentNo}</td>
        <td class="k">No. of Items</td><td class="v">${m.itemCount}</td>
        <td class="k">PO Amount</td><td class="v"><strong>${rs(m.grandTotal)}</strong></td>
      </tr>
    </table>
  </div>`
}

function footHtml(m: Model): string {
  const c = m.c
  const comments = String(c.remark ?? '').trim()
  const terms = String(c.terms_conditions ?? '').trim()

  const components = m.supply === 'Within State'
    ? `<tr><td>CGST</td><td class="v">${rs(m.totalTax / 2)}</td></tr><tr><td>SGST</td><td class="v">${rs(m.totalTax / 2)}</td></tr>`
    : m.supply === 'Interstate'
      ? `<tr><td>IGST</td><td class="v">${rs(m.totalTax)}</td></tr>`
      : ''
  const advance = m.showAdvance
    ? `<tr><td>Advance Payment %</td><td class="v">${fmtPct(m.advancePct)}%</td></tr>
       <tr><td>Advance Amount</td><td class="v">${rs(m.advanceAmount)}</td></tr>`
    : ''

  return `<div class="popdf-foot">
    <div class="popdf-cols">
      <div class="popdf-words"><span class="h">Grand Total in words</span>${esc(amountInWords(m.grandTotal))}</div>
      <table class="popdf-tot">
        <tr><td>Total Before Tax</td><td class="v">${rs(m.beforeTax)}</td></tr>
        ${components}
        <tr><td>Total Tax</td><td class="v">${rs(m.totalTax)}</td></tr>
        <tr class="g"><td>Grand Total</td><td class="v">${rs(m.grandTotal)}</td></tr>
        ${advance}
      </table>
    </div>
    ${comments ? `<div class="popdf-note"><span class="h">Comments</span>${multiline(comments)}</div>` : ''}
    ${terms ? `<div class="popdf-note"><span class="h">Terms &amp; Conditions</span>${multiline(terms)}</div>` : ''}
    <div class="popdf-sign"><span class="co">For ${esc(VITHRAM_COMPANY.name)}</span><span>Authorised Signatory</span></div>
  </div>`
}

// ── Pagination + export ──────────────────────────────────────────────────────

export async function downloadPurchaseOrderPdf(input: PoPdfInput): Promise<void> {
  const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([
    import('html2canvas-pro'),
    import('jspdf'),
  ])
  const m = buildModel(input)

  const host = document.createElement('div')
  host.style.cssText = `position:fixed;top:0;left:-99999px;width:${PAGE_W}px;background:#fff;`
  host.innerHTML = `<style>${CSS}</style>`
  document.body.appendChild(host)

  try {
    if (document.fonts?.ready) await document.fonts.ready

    // Measure the header, table heading, every row and the footer in one probe page.
    const probe = document.createElement('div')
    probe.className = 'popdf-page popdf-probe'
    probe.innerHTML = headHtml(input, m) + tableHtml(m, m.rows.map((_, i) => i)) + footHtml(m)
    host.appendChild(probe)
    const headH = (probe.querySelector('.popdf-head') as HTMLElement).offsetHeight
    const theadH = (probe.querySelector('thead') as HTMLElement).offsetHeight
    const footH = (probe.querySelector('.popdf-foot') as HTMLElement).offsetHeight
    const rowH = Array.from(probe.querySelectorAll('tbody tr')).map(tr => (tr as HTMLElement).offsetHeight)
    host.removeChild(probe)

    const avail = PAGE_H - PAD_Y * 2 - PAGE_NO_RESERVE
    const pages: number[][] = []
    let cur: number[] = []
    let used = 0
    let cap = avail - headH - theadH
    m.rows.forEach((_, i) => {
      if (cur.length > 0 && used + rowH[i] > cap) {
        pages.push(cur)
        cur = []
        used = 0
        cap = avail - theadH
      }
      cur.push(i)
      used += rowH[i]
    })
    pages.push(cur)
    const footerOnOwnPage = used + footH > cap

    const total = pages.length + (footerOnOwnPage ? 1 : 0)
    const watermark = input.isDraft ? '<div class="popdf-wm">DRAFT</div>' : ''
    const pageHtml = (body: string, n: number) =>
      `<div class="popdf-page">${body}${total > 1 ? `<div class="popdf-pgno">Page ${n} of ${total}</div>` : ''}${watermark}</div>`

    const html = pages.map((idx, p) => {
      const isLast = p === pages.length - 1
      return pageHtml(
        (p === 0 ? headHtml(input, m) : '') + tableHtml(m, idx) + (isLast && !footerOnOwnPage ? footHtml(m) : ''),
        p + 1,
      )
    })
    if (footerOnOwnPage) html.push(pageHtml(footHtml(m), total))

    const container = document.createElement('div')
    container.innerHTML = html.join('')
    host.appendChild(container)

    const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4', compress: true })
    const pw = pdf.internal.pageSize.getWidth()
    const ph = pdf.internal.pageSize.getHeight()
    const pageEls = Array.from(container.children) as HTMLElement[]
    for (let i = 0; i < pageEls.length; i++) {
      const canvas = await html2canvas(pageEls[i], {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
        width: PAGE_W,
        height: PAGE_H,
        windowWidth: PAGE_W,
        windowHeight: PAGE_H,
      })
      if (i > 0) pdf.addPage()
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, pw, ph)
    }

    const safeNo = String(input.poNumber || 'PO').replace(/[^\w.-]+/g, '_')
    const name = `${safeNo}${input.amendmentNo > 0 ? `-Amd${input.amendmentNo}` : ''}${input.isDraft ? '-DRAFT' : ''}.pdf`
    pdf.save(name)
  } finally {
    document.body.removeChild(host)
  }
}
