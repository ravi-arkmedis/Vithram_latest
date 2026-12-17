'use client'

import { VITHRAM_COMPANY, VITHRAM_BANK } from '@/lib/constants/vithram-company'
import { pdfThreeColumnParties, pdfTwoColumnDetails, pdfBankAndSignatory, pdfSideBySideSummary } from '@/lib/document-pdf-layout'

/** Compact, searchable PDF drawn from the SELECTED saved Invoice snapshot (including old amendments). */
export async function downloadInvoiceTextPdf(invoice: Record<string, any>, filename: string): Promise<void> {
  const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'), import('jspdf-autotable'),
  ])
  const pdf = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
  const left = 12, right = 198, width = right - left
  let y = 12
  const plain = (v: unknown) => String(v ?? '').replace(/\u20b9/g, 'INR ').replace(/[\r\t]/g,' ').trim() || '—'
  const amt = (v: unknown) => `INR ${(Number(v) || 0).toLocaleString('en-IN', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`
  const snap = invoice.oc_snapshot ?? {}
  const lines: any[] = Array.isArray(invoice.lines) ? invoice.lines : []
  const det = invoice.invoice_details ?? {}
  const totals = invoice.amounts ?? {}
  const date = (v: unknown) => {
    if (!v) return '—'
    const d = new Date(String(v))
    return Number.isNaN(d.getTime()) ? plain(v) : d.toLocaleDateString('en-GB')
  }
  const ensure = (h: number) => { if (y + h > 283) { pdf.addPage(); y = 14 } }
  const section = (name: string) => {
    ensure(8)
    pdf.setFillColor(233, 239, 247); pdf.rect(left, y - 3, width, 6.3, 'F')
    pdf.setTextColor(31, 52, 80); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8.6)
    pdf.text(name, left + 2, y + .7); pdf.setTextColor(0); y += 8
  }
  const text = (label: string, value: unknown, maxWidth = width) => {
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7.7)
    const rows = pdf.splitTextToSize(`${label}: ${plain(value)}`, maxWidth) as string[]
    ensure(rows.length * 3.3 + 1)
    pdf.text(rows, left + 1, y); y += rows.length * 3.3 + 1
  }
  const pair = (label: string, value: unknown) => {
    ensure(4)
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7.6)
    pdf.text(label, left + 1, y)
    pdf.setFont('helvetica', 'bold'); pdf.text(plain(value), right - 1, y, { align: 'right' })
    y += 4
  }
  pdf.setProperties({ title: `Invoice ${plain(invoice.invoice_number)} Amendment ${invoice.amendment_number ?? 0}`, subject: 'Invoice' })

  // Genuine graphics only: scale down first so no full-page raster is embedded.
  const graphic = async (url: string, x: number, yy: number, w: number, h: number) => {
    try {
      const res = await fetch(url)
      if (!res.ok) return
      const bitmap = await createImageBitmap(await res.blob())
      const canvas = document.createElement('canvas')
      canvas.width = 230; canvas.height = Math.max(1, Math.round(bitmap.height * canvas.width / bitmap.width))
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const data = canvas.toDataURL('image/jpeg', .72)
      pdf.addImage(data, 'JPEG', x, yy, w, h)
      bitmap.close()
    } catch { /* text-only fallback if image can't load */ }
  }

  await graphic('/images/vithram-logo.png', right - 14, y - 5, 11, 10)
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(13); pdf.setTextColor(25, 46, 77)
  pdf.text('Invoice', left, y)
  pdf.setTextColor(0); y += 8

  // Matches InvoiceDocument: parties, Invoice Details, Logistics, then the item table.
  y = pdfThreeColumnParties(pdf, [
    { title: 'Invoice From', values: [VITHRAM_COMPANY.name, VITHRAM_COMPANY.address, 'Contact Person: V Support Vithram', 'Email: vsupport@vithram.com', `GSTIN: ${VITHRAM_COMPANY.gstin}`, 'Contact No: 9788747541'] },
    { title: 'Invoice To', values: [snap.customer_name || invoice.customer_name, snap.billing_address, [snap.state, snap.pincode].filter(Boolean).join(' - '), snap.country, snap.email && `Email: ${snap.email}`, snap.mobile_number && `Contact No: ${snap.mobile_number}`, `GSTIN: ${snap.gst_number || ''}`, snap.pan_number && `PAN: ${snap.pan_number}`] },
    { title: 'Shipped To', values: [snap.shipping_address || snap.billing_address, [snap.state, snap.pincode].filter(Boolean).join(' - '), snap.country, `GSTIN: ${snap.gst_number || ''}`] },
  ], y, { left, right })
  section('Invoice Details')
  y = pdfTwoColumnDetails(pdf, [
    ['Invoice Number', invoice.invoice_number], ['Invoice Date', date(invoice.invoice_date)],
    ['Invoice Amendment', invoice.amendment_number ?? 0], ['OC Number', invoice.oc_number],
    ['OC Date', date(snap.oc_date)], ['PO Number', snap.customer_po_number],
    ['PO Date', date(snap.po_date)], ['No of Items', lines.length],
    ['Invoice Amount', amt(invoice.grand_total)], ['Transporter Name', det.transporterName],
    ['Transit Insurance', det.transitInsurance === 'customer' ? 'Customer Scope' : det.transitInsurance === 'vithram' ? 'Vithram Scope' : det.transitInsurance],
    ['Transporter GSTIN', det.transporterGstin], ['Vehicle Number', det.vehicleNumber],
    ['E Way Bill No/Date', [det.eWayBillNumber, det.eWayBillDate && date(det.eWayBillDate)].filter(Boolean).join(' / ')],
    ['No of Boxes', det.noOfBoxes], ['Gross Weight', det.grossWeight == null || String(det.grossWeight).trim() === '' ? '' : `${det.grossWeight} kg`],
    ['Payment Date', date(det.paymentDate)],
  ], y, { left, right })
  // Logistic Details must precede the item table, and each value sits beside its label.
  pdf.setFont('helvetica','bold'); pdf.setFontSize(7.5)
  ensure(5); pdf.text('Logistic Details', left + 1, y); y += 4
  text('Freight Responsibility', det.freightResponsibility === 'prepaid' ? 'Prepaid' : det.freightResponsibility === 'to_pay' ? 'To Pay' : det.freightResponsibility)
  if (String(det.dispatchLocation ?? '').trim()) text('Dispatch Location', det.dispatchLocation)
  text('Transport Mode', det.transportMode)
  autoTable(pdf, {
    startY: y,
    head: [['#', 'Description', 'HSN/SAC Code', 'Quantity', 'Rate', 'Taxable Amount', totals.interstate ? 'IGST' : 'CGST + SGST', 'Total']],
    body: lines.map((l, i) => [
      String(i + 1),
      [l.productCode, l.description, Array.isArray(l.serialNumbers) && l.serialNumbers.length ? `Pump Sr No: ${l.serialNumbers.join(', ')}` : '', l.comments && `Comments: ${l.comments}`].filter(Boolean).map(plain).join('\n'),
      plain(l.hsnCode), `${l.quantity ?? 0} ${plain(l.uom || 'Nos')}`,
      amt(l.rate), amt(l.taxableAfterDiscount),
      `${totals.interstate ? Number(l.igstRate) || 0 : (Number(l.cgstRate) || 0) + (Number(l.sgstRate) || 0)}% · ${amt((Number(l.cgstAmount) || 0) + (Number(l.sgstAmount) || 0) + (Number(l.igstAmount) || 0))}`, 
      amt(l.lineTotal),
    ]),
    margin: {left, right: 210 - right, top: 14, bottom: 14},
    theme: 'grid',
    showHead: 'everyPage',
    styles: { font:'helvetica', fontSize: 7.1, cellPadding: 1.4, overflow:'linebreak', lineColor:[181,190,200], lineWidth: .1 },
    headStyles: { fillColor:[229,236,244], textColor:[23,44,68], fontStyle:'bold' },
    columnStyles: { 0:{cellWidth:7}, 1:{cellWidth:51}, 2:{cellWidth:18}, 3:{cellWidth:18}, 4:{cellWidth:20}, 5:{cellWidth:23}, 6:{cellWidth:20}, 7:{cellWidth:29} },
  })
  y = ((pdf as typeof pdf & {lastAutoTable?: {finalY:number}}).lastAutoTable?.finalY ?? y) + 6
  // Amount in words at left, complete financial calculation at right, like InvoiceDocument.
  const invoiceRight: [string, unknown][] = [
    ['Product/Component Subtotal', amt(totals.subtotal)],
    ['Discount', `- ${amt(totals.discountAmount)}`],
    ['Packing Charges', amt(totals.packingAmount)],
    ['Freight Charges', amt(totals.freightAmount)],
    ['Total Taxable Amount', amt(totals.totalTaxable)],
    ...(totals.interstate ? [['IGST', amt(totals.igstTotal)]] as [string, unknown][] : [
      ['CGST', amt(totals.cgstTotal)], ['SGST', amt(totals.sgstTotal)],
    ] as [string, unknown][]),
  ]
  for (const prefix of ['packing', 'freight'] as const) {
    const tax = Number(totals[`${prefix}CgstAmount`] || 0) + Number(totals[`${prefix}SgstAmount`] || 0) + Number(totals[`${prefix}IgstAmount`] || 0)
    if (tax > 0) {
      const rate = totals.interstate ? Number(totals[`${prefix}IgstRate`] || 0)
        : Number(totals[`${prefix}CgstRate`] || 0) + Number(totals[`${prefix}SgstRate`] || 0)
      invoiceRight.push([`${prefix === 'packing' ? 'Packing' : 'Freight'} Charges Tax (${rate}%)`, amt(tax)])
    }
  }
  const adjustment = Number(totals.roundOffAdjustment || 0)
  invoiceRight.push(
    ['Grand Total Before Round Off', amt(totals.grandTotalBeforeRoundOff ?? Number(invoice.grand_total ?? 0) - adjustment)],
    ['Round-off Adjustment', `${adjustment > 0 ? '+' : adjustment < 0 ? '-' : ''}${amt(Math.abs(adjustment))}`],
    ['Grand Total', amt(invoice.grand_total)],
  )
  const advance = Number(totals.advanceApplied || 0)
  if (advance > 0 || totals.amountPayable != null) invoiceRight.push(
    ['Advance Paid', `- ${amt(advance)}`],
    ['Amount Payable', amt(totals.amountPayable ?? Number(invoice.grand_total || 0) - advance)],
  )
  y = pdfSideBySideSummary(pdf, y, [
    ['Invoice Amount', typeof totals.words === 'string' ? totals.words : totals.words?.total],
  ], invoiceRight, { left, right })
  section('PAYMENT TERMS')
  text('Payment Terms', snap.payment_terms)
  section('TERMS AND CONDITIONS')
  text('Terms And Conditions', 'This is a computer generated document')
  y = await pdfBankAndSignatory(pdf, y + 2, VITHRAM_BANK, { left, right })
  pdf.save(filename)
}
