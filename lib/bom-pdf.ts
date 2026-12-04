'use client'

/**
 * Direct-download PDF for a SAVED BOM (standard or customized).
 *
 * Draws real vector text and table borders with jsPDF + jspdf-autotable instead of
 * screenshotting the page, so the file stays small and every Item Code / Item Name is
 * selectable and searchable. A4 landscape; long values wrap inside their cells; the table
 * heading repeats on every page and a component row is never split across pages.
 *
 * Every value comes from the saved BOM passed in. Blank Doc No / Date print as a dash,
 * they are never invented.
 */

export interface BomPdfRow {
  pos_no?: string | null
  item_code?: string | null
  part_name?: string | null
  drawing_no?: string | null
  drawing_reviewed_date?: string | null
  dimension?: string | null
  material?: string | null
  qty?: string | null
  uom?: string | null
  remarks?: string | null
}

export interface BomPdfData {
  product_name: string
  product_code?: string | null
  doc_no?: string | null
  rev_no?: string | null
  report_date?: string | null
  rev_date?: string | null
  rows: BomPdfRow[]
  bom_kind?: 'standard' | 'customized' | null
  customized_item_id?: string | null
  source_rev_no?: string | null
  source_product_code?: string | null
  source_product_name?: string | null
}

const MARGIN = 10
const DASH = '-'
const INK: [number, number, number] = [15, 23, 42]
const MUTED: [number, number, number] = [71, 85, 105]
const HEAD_BG: [number, number, number] = [241, 245, 249]

// Column widths in mm. They sum to 277 = A4 landscape (297) minus 2 x 10 margins.
const COLUMN_WIDTHS = [12, 34, 52, 28, 22, 28, 32, 14, 12, 43]

const txt = (v: unknown) => String(v ?? '').trim()
const orDash = (v: unknown) => txt(v) || DASH

export async function downloadBomPdf(data: BomPdfData, filename: string): Promise<void> {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ])

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true })
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  const contentW = pageW - MARGIN * 2

  doc.setProperties({
    title: `BOM ${txt(data.product_name)} Rev ${txt(data.rev_no) || '00'}`,
    subject: 'Bill of Materials',
    creator: 'Vithram India',
  })

  // ── Letterhead: company name on the left, Doc No / Rev No / Date on the right ──
  const metaW = 95
  const labelW = 28
  const nameW = contentW - metaW
  const meta: [string, string][] = [
    ['Doc No:', orDash(data.doc_no)],
    ['Rev No:', txt(data.rev_no) || '00'],
    ['Date:', orDash(data.report_date)],
  ]

  doc.setFontSize(8)
  doc.setFont('helvetica', 'normal')
  const metaRowH = meta.map(([, value]) => {
    const lines = doc.splitTextToSize(value, metaW - labelW - 4) as string[]
    return Math.max(7, lines.length * 3.6 + 3)
  })
  const letterheadH = metaRowH.reduce((a, b) => a + b, 0)

  const top = MARGIN
  doc.setDrawColor(...INK)
  doc.setLineWidth(0.5)
  doc.rect(MARGIN, top, contentW, letterheadH)
  doc.line(MARGIN + nameW, top, MARGIN + nameW, top + letterheadH)

  doc.setTextColor(...INK)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.text('VITHRAM INDIA', MARGIN + nameW / 2, top + letterheadH / 2 + 1.8, { align: 'center' })

  doc.setFontSize(8)
  doc.setLineWidth(0.2)
  let y = top
  meta.forEach(([label, value], i) => {
    const h = metaRowH[i]
    if (i > 0) doc.line(MARGIN + nameW, y, MARGIN + contentW, y)
    doc.line(MARGIN + nameW + labelW, y, MARGIN + nameW + labelW, y + h)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...INK)
    doc.text(label, MARGIN + nameW + 2, y + 4.6)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(...MUTED)
    doc.text(doc.splitTextToSize(value, metaW - labelW - 4) as string[], MARGIN + nameW + labelW + 2, y + 4.6)
    y += h
  })

  // ── Part list line (+ customized details when applicable) ──
  const partParts = [txt(data.product_name)]
  if (txt(data.product_code)) partParts.push(`(${txt(data.product_code)})`)
  let partText = partParts.join(' ')
  if (txt(data.rev_date)) partText += `     Rev Date: ${txt(data.rev_date)}`

  const partLabel = 'Part List For:'
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  const partLabelW = doc.getTextWidth(partLabel) + 2
  const partLines = doc.splitTextToSize(partText, contentW - partLabelW - 6) as string[]

  let customLines: string[] = []
  if (data.bom_kind === 'customized') {
    const source = txt(data.source_product_name) || txt(data.source_product_code) || DASH
    const rev = txt(data.source_rev_no) ? ` (Rev ${txt(data.source_rev_no)})` : ''
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    customLines = doc.splitTextToSize(
      `Customized Item ID: ${orDash(data.customized_item_id)}     Source standard BOM: ${source}${rev}`,
      contentW - 6,
    ) as string[]
  }

  const partH = 3 + partLines.length * 4.4 + (customLines.length ? customLines.length * 3.8 + 1.5 : 0) + 2
  const partTop = top + letterheadH
  doc.setLineWidth(0.5)
  doc.rect(MARGIN, partTop, contentW, partH)

  doc.setFontSize(9)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...MUTED)
  doc.text(partLabel, MARGIN + 3, partTop + 5.2)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...INK)
  doc.text(partLines, MARGIN + 3 + partLabelW, partTop + 5.2)
  if (customLines.length) {
    doc.setFontSize(8)
    doc.setTextColor(...MUTED)
    doc.text(customLines, MARGIN + 3, partTop + 5.2 + partLines.length * 4.4 + 0.6)
  }

  // ── Component table ──
  const head = [
    'BOM Line No.',
    'Item Code',
    'Item Name',
    'Drawing No.',
    'Drawing Reviewed Date',
    'Dimension',
    'Material',
    'Qty',
    'UOM',
    'Remarks',
  ]
  const body =
    data.rows.length === 0
      ? [[{ content: 'No parts added yet.', colSpan: head.length, styles: { halign: 'center' as const, textColor: MUTED } }]]
      : data.rows.map((r) => [
          txt(r.pos_no),
          orDash(r.item_code),
          txt(r.part_name),
          txt(r.drawing_no),
          txt(r.drawing_reviewed_date),
          txt(r.dimension),
          txt(r.material),
          txt(r.qty),
          txt(r.uom),
          txt(r.remarks),
        ])

  const columnStyles: Record<number, { cellWidth: number }> = {}
  COLUMN_WIDTHS.forEach((w, i) => {
    columnStyles[i] = { cellWidth: w }
  })

  autoTable(doc, {
    startY: partTop + partH,
    head: [head],
    body,
    theme: 'grid',
    margin: { top: MARGIN, left: MARGIN, right: MARGIN, bottom: 12 },
    tableWidth: contentW,
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 1.8,
      overflow: 'linebreak',
      valign: 'top',
      lineColor: [148, 163, 184],
      lineWidth: 0.2,
      textColor: INK,
    },
    headStyles: {
      fillColor: HEAD_BG,
      textColor: MUTED,
      fontStyle: 'bold',
      valign: 'middle',
      lineColor: INK,
      lineWidth: 0.2,
    },
    columnStyles,
  })

  // Page numbers once the final page count is known.
  const total = doc.getNumberOfPages()
  for (let p = 1; p <= total; p++) {
    doc.setPage(p)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...MUTED)
    doc.text(`Page ${p} of ${total}`, pageW - MARGIN, pageH - 5, { align: 'right' })
  }

  doc.save(filename)
}
