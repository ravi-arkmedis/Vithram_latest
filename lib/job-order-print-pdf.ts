import { VITHRAM_COMPANY } from '@/lib/constants/vithram-company'

export interface JobOrderPrintDrawing { drawing_no: string; revision_no: string }
export interface JobOrderPrintMaterial {
  material_code: string
  description: string
  heat_batch_no: string
  qty: number | null
  uom: string
}

/** Everything the vendor PDF prints. Built server-side from the SAVED Job Order only. */
export interface JobOrderPrintData {
  joNumber: string
  joDate: string | null
  status: string
  marking: 'draft' | 'cancelled' | null
  sentDate: string | null
  expectedReturnDate: string | null
  vendorName: string
  vendorAddress: string
  contactPerson: string
  phone: string
  email: string
  workOrderNo: string
  customerOrderNo: string
  componentCode: string
  componentName: string
  joQty: number | null
  uom: string
  operationCode: string
  operationName: string
  vendorWorkCentre: string
  operationDescription: string
  drawings: JobOrderPrintDrawing[]
  materials: JobOrderPrintMaterial[]
  specialInstructions: string
  rateReference: string
  transportTerms: string
  paymentTerms: string
  qcRequired: string
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** YYYY-MM-DD -> dd-Mon-yyyy without any timezone shift; blank stays blank. */
function fmtDate(value: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ''))
  if (!m) return ''
  return `${m[3]}-${MONTHS[Number(m[2]) - 1] ?? m[2]}-${m[1]}`
}

function fmtQty(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(Number(n))) return ''
  return String(Math.round(Number(n) * 1000) / 1000)
}

async function loadImage(url: string): Promise<{ dataUrl: string; w: number; h: number } | null> {
  try {
    return await new Promise(resolve => {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => {
        const canvas = document.createElement('canvas')
        canvas.width = img.naturalWidth
        canvas.height = img.naturalHeight
        const ctx = canvas.getContext('2d')
        if (!ctx) return resolve(null)
        ctx.drawImage(img, 0, 0)
        resolve({ dataUrl: canvas.toDataURL('image/png'), w: img.naturalWidth, h: img.naturalHeight })
      }
      img.onerror = () => resolve(null)
      img.src = url
    })
  } catch {
    return null
  }
}

interface Cell {
  w: number
  label?: string
  value?: string
  bold?: boolean
  size?: number
  fill?: boolean
  align?: 'left' | 'right'
}

const PAGE_W = 210
const PAGE_H = 297
const MARGIN = 10
const CONTENT_W = PAGE_W - MARGIN * 2
const BOTTOM = 283
const PAD = 1.6
const LABEL_PT = 6.5
const DEFAULT_PT = 9
const lineHeight = (pt: number) => pt * 0.3528 * 1.3

/** Builds the vendor Job Order PDF (selectable text, A4 portrait, multi-page when needed). */
export async function downloadJobOrderPdf(data: JobOrderPrintData): Promise<void> {
  const [{ jsPDF }, logo] = await Promise.all([
    import('jspdf'),
    loadImage('/images/vithram-logo.png'),
  ])
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })

  const markingText = data.marking === 'draft'
    ? 'DRAFT \u2014 NOT FOR DISPATCH'
    : data.marking === 'cancelled' ? 'CANCELLED \u2014 NOT VALID FOR DISPATCH' : null
  const contentTop = markingText ? 19 : 10
  let y = contentTop

  doc.setLineWidth(0.25)
  doc.setDrawColor(90, 90, 90)

  const setFont = (pt: number, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal')
    doc.setFontSize(pt)
  }

  function drawBanner() {
    if (!markingText) return
    doc.setDrawColor(190, 30, 30)
    doc.setLineWidth(0.5)
    doc.rect(MARGIN, 8, CONTENT_W, 7.5)
    setFont(11, true)
    doc.setTextColor(190, 30, 30)
    doc.text(markingText, PAGE_W / 2, 13.2, { align: 'center' })
    doc.setTextColor(0, 0, 0)
    doc.setDrawColor(90, 90, 90)
    doc.setLineWidth(0.25)
  }

  function newPage() {
    doc.addPage()
    drawBanner()
    y = contentTop
  }

  function ensure(h: number) {
    if (y + h > BOTTOM) newPage()
  }

  function wrap(text: string, width: number, pt: number, bold: boolean): string[] {
    setFont(pt, bold)
    const out: string[] = []
    for (const para of String(text ?? '').split(/\r?\n/)) {
      if (!para.trim()) { out.push(''); continue }
      out.push(...(doc.splitTextToSize(para, width) as string[]))
    }
    return out.length ? out : ['']
  }

  function measure(cell: Cell): { lines: string[]; h: number } {
    const pt = cell.size ?? DEFAULT_PT
    const lines = cell.value ? wrap(cell.value, cell.w - PAD * 2, pt, !!cell.bold) : []
    const h = PAD * 2
      + (cell.label ? lineHeight(LABEL_PT) + 0.6 : 0)
      + Math.max(lines.length, 1) * lineHeight(pt)
    return { lines, h }
  }

  function drawCell(cell: Cell, x: number, top: number, h: number, lines: string[]) {
    if (cell.fill) {
      doc.setFillColor(232, 232, 232)
      doc.rect(x, top, cell.w, h, 'FD')
    } else {
      doc.rect(x, top, cell.w, h)
    }
    let ty = top + PAD
    if (cell.label) {
      setFont(LABEL_PT)
      doc.setTextColor(95, 95, 95)
      doc.text(cell.label, x + PAD, ty + lineHeight(LABEL_PT) * 0.78)
      doc.setTextColor(0, 0, 0)
      ty += lineHeight(LABEL_PT) + 0.6
    }
    const pt = cell.size ?? DEFAULT_PT
    setFont(pt, !!cell.bold)
    for (const line of lines) {
      if (cell.align === 'right') doc.text(line, x + cell.w - PAD, ty + lineHeight(pt) * 0.78, { align: 'right' })
      else doc.text(line, x + PAD, ty + lineHeight(pt) * 0.78)
      ty += lineHeight(pt)
    }
  }

  /** A single bordered row of cells sharing one height. */
  function row(cells: Cell[], minHeight = 0) {
    const measured = cells.map(measure)
    const h = Math.max(minHeight, ...measured.map(m => m.h))
    ensure(h)
    let x = MARGIN
    cells.forEach((c, i) => { drawCell(c, x, y, h, measured[i].lines); x += c.w })
    y += h
  }

  /** A full-width labelled text area that continues across pages instead of being cut off. */
  function textBlock(label: string, value: string, bold = false) {
    const pt = DEFAULT_PT
    const lines = wrap(value, CONTENT_W - PAD * 2, pt, bold)
    let index = 0
    let first = true
    while (index < lines.length) {
      const head = lineHeight(LABEL_PT) + 0.6
      const minNeeded = PAD * 2 + head + lineHeight(pt)
      if (y + minNeeded > BOTTOM) newPage()
      const fit = Math.max(1, Math.floor((BOTTOM - y - PAD * 2 - head) / lineHeight(pt)))
      const chunk = lines.slice(index, index + fit)
      const h = PAD * 2 + head + chunk.length * lineHeight(pt)
      drawCell(
        { w: CONTENT_W, label: first ? label : `${label} (continued)`, bold, size: pt },
        MARGIN, y, h, chunk,
      )
      y += h
      index += chunk.length
      first = false
    }
  }

  /** Grid with a shaded heading row that repeats on every page the table continues onto. */
  function table(cols: { w: number; header: string; align?: 'left' | 'right' }[], rows: string[][]) {
    const headerCells: Cell[] = cols.map(c => ({ w: c.w, value: c.header, bold: true, size: 8.5, fill: true, align: c.align }))
    const drawHeader = () => row(headerCells)
    const rowCells = (r: string[]): Cell[] => cols.map((c, i) => ({ w: c.w, value: r[i] ?? '', size: 8.5, align: c.align }))
    const heightOf = (cells: Cell[]) => Math.max(...cells.map(c => measure(c).h))

    const headerH = heightOf(headerCells)
    const firstH = rows.length ? heightOf(rowCells(rows[0])) : 0
    ensure(headerH + firstH)
    drawHeader()
    for (const r of rows) {
      const cells = rowCells(r)
      if (y + heightOf(cells) > BOTTOM) {
        newPage()
        drawHeader()
      }
      row(cells)
    }
  }

  // ── Title + company / JO header ─────────────────────────────────────────────
  drawBanner()
  setFont(13, true)
  doc.text('JOB ORDER', PAGE_W / 2, y + 4.2, { align: 'center' })
  y += 7

  const company = VITHRAM_COMPANY
  const companyLines = [
    ...company.address.split('\n').map(s => s.trim()).filter(Boolean),
    `GSTIN: ${company.gstin}`,
    `Email: ${company.email}`,
  ]
  const leftW = 125
  const rightW = CONTENT_W - leftW
  const logoH = logo ? Math.min(12, (logo.h / logo.w) * 38) : 0
  const logoW = logo ? (logo.w / logo.h) * logoH : 0
  const companyH = PAD + (logo ? logoH + 1.5 : 0)
    + lineHeight(9.5) + companyLines.length * lineHeight(8) + PAD
  const rightH = Math.max(
    measure({ w: rightW, label: 'JO Number', value: data.joNumber, bold: true, size: 11 }).h
      + measure({ w: rightW, label: 'JO Date', value: fmtDate(data.joDate), size: 9.5 }).h,
    companyH,
  )
  ensure(rightH)
  doc.rect(MARGIN, y, leftW, rightH)
  let cy = y + PAD
  if (logo) {
    doc.addImage(logo.dataUrl, 'PNG', MARGIN + PAD, cy, logoW, logoH)
    cy += logoH + 1.5
  }
  setFont(9.5, true)
  doc.text(company.name.toUpperCase(), MARGIN + PAD, cy + lineHeight(9.5) * 0.78)
  cy += lineHeight(9.5)
  setFont(8)
  for (const line of companyLines) {
    doc.text(line, MARGIN + PAD, cy + lineHeight(8) * 0.78)
    cy += lineHeight(8)
  }
  const joNoMeasure = measure({ w: rightW, label: 'JO Number', value: data.joNumber, bold: true, size: 11 })
  const halfH = rightH / 2
  drawCell({ w: rightW, label: 'JO Number', bold: true, size: 11 }, MARGIN + leftW, y, halfH, joNoMeasure.lines)
  drawCell(
    { w: rightW, label: 'JO Date', size: 9.5 },
    MARGIN + leftW, y + halfH, halfH, wrap(fmtDate(data.joDate), rightW - PAD * 2, 9.5, false),
  )
  y += rightH + 2

  // ── Vendor block ────────────────────────────────────────────────────────────
  const half = CONTENT_W / 2
  row([
    { w: half, value: 'Vendor', bold: true, size: 9, fill: true },
    { w: half, value: 'Contact details', bold: true, size: 9, fill: true },
  ])
  const rightLines = [
    ...wrap(`Contact Person: ${data.contactPerson}`.trimEnd(), half - PAD * 2, 8.5, false),
    ...wrap(`Contact No.: ${data.phone}`.trimEnd(), half - PAD * 2, 8.5, false),
    ...wrap(`Email: ${data.email}`.trimEnd(), half - PAD * 2, 8.5, false),
  ]
  const vendorH = PAD * 2 + Math.max(
    wrap(data.vendorName, half - PAD * 2, 9.5, true).length * lineHeight(9.5)
      + (data.vendorAddress ? wrap(data.vendorAddress, half - PAD * 2, 8.5, false).length * lineHeight(8.5) : 0),
    rightLines.length * lineHeight(8.5),
  )
  ensure(vendorH)
  doc.rect(MARGIN, y, half, vendorH)
  doc.rect(MARGIN + half, y, half, vendorH)
  let vy = y + PAD
  setFont(9.5, true)
  for (const line of wrap(data.vendorName, half - PAD * 2, 9.5, true)) {
    doc.text(line, MARGIN + PAD, vy + lineHeight(9.5) * 0.78)
    vy += lineHeight(9.5)
  }
  setFont(8.5)
  for (const line of data.vendorAddress ? wrap(data.vendorAddress, half - PAD * 2, 8.5, false) : []) {
    doc.text(line, MARGIN + PAD, vy + lineHeight(8.5) * 0.78)
    vy += lineHeight(8.5)
  }
  let ry = y + PAD
  setFont(8.5)
  for (const line of rightLines) {
    doc.text(line, MARGIN + half + PAD, ry + lineHeight(8.5) * 0.78)
    ry += lineHeight(8.5)
  }
  y += vendorH + 2

  // ── Work Order / component ──────────────────────────────────────────────────
  row([
    { w: half, label: 'Work Order No.', value: data.workOrderNo, size: 9.5 },
    { w: half, label: 'Customer Order No.', value: data.customerOrderNo, size: 9.5 },
  ])
  const componentText = [data.componentCode, data.componentName].filter(Boolean).join(' / ')
  const qtyText = [fmtQty(data.joQty), data.uom].filter(Boolean).join(' ')
  row([
    { w: half, label: 'Component Code / Name', value: componentText, bold: true, size: 9.5 },
    { w: half, label: 'JO Qty / UOM', value: qtyText, bold: true, size: 9.5 },
  ])
  y += 2

  // ── Operation ───────────────────────────────────────────────────────────────
  const operationText = [data.operationCode, data.operationName].filter(Boolean).join(' / ')
  row([
    { w: half, label: 'Operation Code / Name', value: operationText, size: 9.5 },
    { w: half, label: 'Vendor Work Centre', value: data.vendorWorkCentre, size: 9.5 },
  ])
  if (data.operationDescription.trim()) textBlock('Operation Description', data.operationDescription)
  y += 2

  // ── Drawings ────────────────────────────────────────────────────────────────
  if (data.drawings.length > 0) {
    table(
      [{ w: 130, header: 'Drawing No.' }, { w: 60, header: 'Revision No.' }],
      data.drawings.map(d => [d.drawing_no, d.revision_no]),
    )
    y += 2
  }

  // ── Material to be sent ─────────────────────────────────────────────────────
  ensure(8)
  setFont(9, true)
  doc.text('Material to Be Sent', MARGIN, y + 3.4)
  y += 5
  const materialRows = data.materials.length
    ? data.materials.map((m, i) => [String(i + 1), m.material_code, m.description, m.heat_batch_no, fmtQty(m.qty), m.uom])
    : [['', 'No material linked to this Job Order.', '', '', '', '']]
  table(
    [
      { w: 12, header: 'S.No.' },
      { w: 34, header: 'Material (Item)' },
      { w: 68, header: 'Description' },
      { w: 38, header: 'Heat / Batch No.' },
      { w: 24, header: 'Qty', align: 'right' },
      { w: 14, header: 'UOM' },
    ],
    materialRows,
  )
  y += 2

  // ── Dates ───────────────────────────────────────────────────────────────────
  row([
    { w: half, label: 'Expected Return Date', value: fmtDate(data.expectedReturnDate), bold: true, size: 12 },
    { w: half, label: 'Sent Date', value: data.marking === 'draft' ? '' : fmtDate(data.sentDate), size: 10 },
  ])
  y += 2

  // ── Special instructions (omitted when empty) ───────────────────────────────
  if (data.specialInstructions.trim()) {
    textBlock('Special Instructions', data.specialInstructions)
    y += 2
  }

  // ── Reference and terms ─────────────────────────────────────────────────────
  row([
    { w: 70, label: 'Rate Reference', value: data.rateReference, size: 9.5 },
    { w: 40, label: 'Transport Terms', value: data.transportTerms, size: 9.5 },
    { w: 45, label: 'Payment Terms', value: data.paymentTerms, size: 9.5 },
    { w: 35, label: 'QC Required', value: data.qcRequired, bold: true, size: 9.5 },
  ])
  y += 3

  // ── Paper acknowledgement + authorisation (kept together at the end) ────────
  const sigH = 34
  ensure(sigH)
  doc.rect(MARGIN, y, half, sigH)
  doc.rect(MARGIN + half, y, half, sigH)
  setFont(9, true)
  doc.text('Received by Vendor', MARGIN + PAD, y + 5)
  setFont(8.5)
  const lineStart = MARGIN + PAD + 14
  const lineEnd = MARGIN + half - 8
  ;(['Name:', 'Signature:', 'Date:'] as const).forEach((label, i) => {
    const ly = y + 14 + i * 7
    doc.text(label, MARGIN + PAD, ly)
    doc.line(lineStart + (label === 'Signature:' ? 2 : 0), ly + 0.6, lineEnd, ly + 0.6)
  })
  setFont(9, true)
  doc.text(`For ${company.name.toUpperCase()}`, MARGIN + half + PAD, y + 5)
  setFont(8.5)
  doc.text('Authorised Signatory', MARGIN + half + PAD, y + sigH - 3)

  // ── Footer on every page: JO Number + Page X of Y ───────────────────────────
  const pageCount = doc.getNumberOfPages()
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p)
    setFont(8)
    doc.setTextColor(80, 80, 80)
    doc.text(`JO Number: ${data.joNumber}`, MARGIN, PAGE_H - 8)
    doc.text(`Page ${p} of ${pageCount}`, PAGE_W - MARGIN, PAGE_H - 8, { align: 'right' })
    doc.setTextColor(0, 0, 0)
  }

  doc.save(`${data.joNumber || 'job-order'}.pdf`)
}
