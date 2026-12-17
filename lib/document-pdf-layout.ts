/** Shared, read-only A4 vector helpers. The customer-facing JSX previews remain unchanged. */
export type PdfDocument = {
  addPage: () => void
  setFont: (family: string, style: string) => any
  setFontSize: (size: number) => any
  setTextColor: (r: number, g?: number, b?: number) => any
  setFillColor: (r: number, g?: number, b?: number) => any
  rect: (x: number, y: number, width: number, height: number, style: string) => any
  text: (text: string | string[], x: number, y: number, options?: any) => any
  splitTextToSize: (text: string, width: number) => string[]
}

export const safePdfValue = (value: unknown) => String(value ?? '').replace(/\u20b9/g, 'INR ').trim() || '—'

/** Draw the three party columns from the document preview, preserving their order and wrapping. */
export function pdfThreeColumnParties(
  pdf: PdfDocument,
  columns: { title: string, values: unknown[] }[],
  y: number,
  opts: { left?: number, right?: number, bottom?: number } = {},
): number {
  const left = opts.left ?? 12, right = opts.right ?? 198, bottom = opts.bottom ?? 281
  const gap = 4, cellWidth = (right - left - 2 * gap) / 3
  const blocks = columns.map(column => {
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7)
    const rows = column.values.filter(v => v !== null && v !== undefined && String(v).trim() !== '')
      .flatMap(v => pdf.splitTextToSize(safePdfValue(v), cellWidth - 2))
    return { title: column.title, rows }
  })
  const height = 7 + Math.max(0, ...blocks.map(block => block.rows.length)) * 3 + 2
  if (y + height > bottom) { pdf.addPage(); y = 15 }
  blocks.forEach((block, index) => {
    const x = left + index * (cellWidth + gap)
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5)
    const titleLines = pdf.splitTextToSize(block.title, cellWidth - 2)
    pdf.text(titleLines, x, y)
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7)
    pdf.text(block.rows, x, y + 7)
  })
  return y + height + 3
}

/** Preview's two-column label/value document details, with no one-line truncation. */
export function pdfTwoColumnDetails(
  pdf: PdfDocument,
  rows: [string, unknown][],
  y: number,
  opts: { left?: number, right?: number, bottom?: number } = {},
): number {
  const left = opts.left ?? 12, right = opts.right ?? 198, bottom = opts.bottom ?? 281
  const gap = 6, cellWidth = (right - left - gap) / 2
  for (let index = 0; index < rows.length; index += 2) {
    const pair = rows.slice(index, index + 2)
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7.2)
    const cells = pair.map(([label, value]) => pdf.splitTextToSize(`${label}: ${safePdfValue(value)}`, cellWidth - 2))
    const height = Math.max(...cells.map(c => c.length)) * 3.25 + 1.5
    if (y + height > bottom) { pdf.addPage(); y = 15 }
    cells.forEach((lines, column) => pdf.text(lines, left + column * (cellWidth + gap), y))
    y += height
  }
  return y + 2
}

/** Keep bank details and the signature on one page as in both OC and Invoice previews. */
export async function pdfBankAndSignatory(
  pdf: PdfDocument,
  y: number,
  bank: { bank_name: string, ac_name: string, ac_number: string, branch: string, ifsc_code: string, micr_code: string, swift_code: string },
  opts: { left?: number, right?: number, bottom?: number } = {},
): Promise<number> {
  const left = opts.left ?? 12, right = opts.right ?? 198, bottom = opts.bottom ?? 281
  if (y + 39 > bottom) { pdf.addPage(); y = 15 }
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8)
  pdf.text('Bank Details:', left, y)
  pdf.text('For Vithram India', right, y, { align: 'right' })
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7)
  const rows = [
    `Bank Name: ${bank.bank_name}`, `A/C Name: ${bank.ac_name}`,
    `A/C Number: ${bank.ac_number}`, `Branch: ${bank.branch}`,
    `IFSC: ${bank.ifsc_code}`, `MICR: ${bank.micr_code}`, `SWIFT Code: ${bank.swift_code}`,
  ]
  let ty = y + 4
  for (const row of rows) { pdf.text(safePdfValue(row), left, ty); ty += 3.4 }
  try {
    const response = await fetch('/images/vithram-stamp.png')
    if (response.ok && typeof document !== 'undefined') {
      const bitmap = await createImageBitmap(await response.blob())
      const canvas = document.createElement('canvas')
      canvas.width = 160
      canvas.height = Math.max(1, Math.round(bitmap.height * canvas.width / bitmap.width))
      const context = canvas.getContext('2d')
      if (context) {
        context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height)
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
        ;(pdf as any).addImage(canvas.toDataURL('image/jpeg', .72), 'JPEG', right - 22, y + 2, 20, 20)
      }
      bitmap.close()
    }
  } catch { /* image fallback must not drop the text or prevent the download */ }
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5)
  pdf.text('Authorised Signatory', right, y + 31, { align: 'right' })
  return y + 39
}

/** Draw only a small, compressed logo image; never embed a full-resolution raster source. */
export async function pdfSmallLogo(
  pdf: PdfDocument,
  x: number,
  y: number,
  width = 11,
  height = 11,
): Promise<void> {
  try {
    if (typeof document === 'undefined') return
    const response = await fetch('/images/vithram-logo.png')
    if (!response.ok) return
    const bitmap = await createImageBitmap(await response.blob())
    const canvas = document.createElement('canvas')
    canvas.width = 180
    canvas.height = Math.max(1, Math.round(bitmap.height * canvas.width / bitmap.width))
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      ;(pdf as any).addImage(canvas.toDataURL('image/jpeg', 0.78), 'JPEG', x, y, width, height)
    }
    bitmap.close()
  } catch { /* fallback: keep the document's text and table intact */ }
}

/** Preview's two-column financial summary: amount-in-words left, calculations right. */
export function pdfSideBySideSummary(
  pdf: PdfDocument,
  y: number,
  leftRows: [string, unknown][],
  rightRows: [string, unknown][],
  options: { left?: number, right?: number, bottom?: number } = {},
): number {
  const left = options.left ?? 12, right = options.right ?? 198, bottom = options.bottom ?? 281
  const gap = 8, width = (right - left - gap) / 2
  const leftData = leftRows.flatMap(([label, value]) => {
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7)
    return pdf.splitTextToSize(`${label}: ${safePdfValue(value)}`, width - 2)
  })
  const leftHeight = leftData.length * 3.3 + 3
  const rightHeight = rightRows.length * 4 + 4
  const height = Math.max(leftHeight, rightHeight)
  if (y + height > bottom) { pdf.addPage(); y = 15 }
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7)
  pdf.text(leftData, left + 1, y)
  let rightY = y
  for (const [label, rawValue] of rightRows) {
    const isTotal = label === 'Grand Total'
    pdf.setFont('helvetica', isTotal ? 'bold' : 'normal')
    pdf.setFontSize(isTotal ? 8.5 : 7)
    const labelLines = pdf.splitTextToSize(label, width * .57)
    const display = safePdfValue(rawValue)
    pdf.text(labelLines, left + width + gap, rightY)
    pdf.text(display, right - 1, rightY, { align: 'right' })
    rightY += Math.max(1, labelLines.length) * 3.35 + .8
  }
  return Math.max(y + leftHeight, rightY) + 3
}
