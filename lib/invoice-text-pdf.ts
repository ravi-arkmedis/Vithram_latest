'use client'

import { VITHRAM_COMPANY, VITHRAM_BANK } from '@/lib/constants/vithram-company'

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

  await graphic('/images/vithram-logo.png', left, y - 5, 11, 10)
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(13); pdf.setTextColor(25, 46, 77)
  pdf.text('TAX INVOICE', left + 15, y)
  pdf.setFontSize(8.3); pdf.text(plain(invoice.invoice_number), right, y, {align: 'right'})
  pdf.setTextColor(0); y += 6
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8.3); pdf.text(VITHRAM_COMPANY.name, left, y); y += 4
  pdf.setFont('helvetica','normal'); pdf.setFontSize(7)
  const addresses = pdf.splitTextToSize(VITHRAM_COMPANY.address.replace(/\n/g, ', '), width) as string[]
  pdf.text(addresses, left, y); y += addresses.length * 3 + 3

  section('INVOICE & CUSTOMER DETAILS')
  text('Invoice Number', invoice.invoice_number)
  text('Amendment', invoice.amendment_number ?? 0)
  text('Invoice Date', date(invoice.invoice_date))
  text('Customer', snap.customer_name || invoice.customer_name)
  text('Bill To', snap.billing_address)
  text('Ship To', snap.shipping_address || snap.billing_address)
  text('Customer GSTIN', snap.gst_number)
  text('OC Number', invoice.oc_number)
  text('Customer PO Number', snap.customer_po_number)
  text('Customer PO Date', date(snap.po_date))

  section('ITEMS')
  autoTable(pdf, {
    startY: y,
    head: [['#', 'Description / Pump Sr No', 'HSN/SAC', 'Qty', 'Rate', 'Taxable', 'GST', 'Total']],
    body: lines.map((l, i) => [
      String(i + 1),
      [l.productCode, l.description, Array.isArray(l.serialNumbers) && l.serialNumbers.length ? `Pump Sr No: ${l.serialNumbers.join(', ')}` : '', l.comments && `Comments: ${l.comments}`].filter(Boolean).map(plain).join('\n'),
      plain(l.hsnCode), `${l.quantity ?? 0} ${plain(l.uom || 'Nos')}`,
      amt(l.rate), amt(l.taxableAfterDiscount),
      amt((Number(l.cgstAmount) || 0) + (Number(l.sgstAmount) || 0) + (Number(l.igstAmount) || 0)),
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
  section('AMOUNTS')
  pair('Subtotal', amt(totals.subtotal))
  pair('Discount', `- ${amt(totals.discountAmount)}`)
  if (Number(totals.packingAmount)) pair('Packing Charges', amt(totals.packingAmount))
  if (Number(totals.freightAmount)) pair('Freight Charges', amt(totals.freightAmount))
  pair('Total Taxable Amount', amt(totals.totalTaxable))
  if (Number(totals.cgstTotal)) pair('CGST', amt(totals.cgstTotal))
  if (Number(totals.sgstTotal)) pair('SGST', amt(totals.sgstTotal))
  if (Number(totals.igstTotal)) pair('IGST', amt(totals.igstTotal))
  if (Number(totals.roundOffAdjustment)) pair('Round-off Adjustment', amt(totals.roundOffAdjustment))
  pair('Grand Total', amt(invoice.grand_total))
  if (Number(totals.advanceApplied)) pair('Advance Paid', amt(totals.advanceApplied))
  if (totals.amountPayable != null) pair('Amount Payable', amt(totals.amountPayable))
  text('Invoice Amount in Words', typeof totals.words === 'string' ? totals.words : totals.words?.total)
  section('LOGISTIC DETAILS')
  text('Freight Responsibility', det.freightResponsibility === 'prepaid' ? 'Prepaid' : det.freightResponsibility === 'to_pay' ? 'To Pay' : det.freightResponsibility)
  if (String(det.dispatchLocation ?? '').trim()) text('Dispatch Location', det.dispatchLocation)
  text('Transport Mode', det.transportMode)
  text('Transporter', det.transporterName)
  text('Vehicle Number', det.vehicleNumber)
  text('E Way Bill No / Date', [det.eWayBillNumber, det.eWayBillDate && date(det.eWayBillDate)].filter(Boolean).join(' / '))
  text('No of Boxes', det.noOfBoxes)
  text('Gross Weight (kg)', det.grossWeight)
  text('Transit Insurance', det.transitInsurance === 'customer' ? 'Customer Scope' : det.transitInsurance === 'vithram' ? 'Vithram Scope' : det.transitInsurance)
  section('PAYMENT TERMS')
  text('Payment Terms', snap.payment_terms)
  text('Terms and Conditions', 'This is a computer generated document')

  // Bank details and authorised signature must not be split across pages.
  ensure(40)
  section('BANK DETAILS & AUTHORISED SIGNATORY')
  text('Bank', `${VITHRAM_BANK.bank_name} | ${VITHRAM_BANK.ac_name}`)
  text('Account Number', VITHRAM_BANK.ac_number)
  text('Branch / IFSC', `${VITHRAM_BANK.branch} / ${VITHRAM_BANK.ifsc_code}`)
  text('MICR / SWIFT', `${VITHRAM_BANK.micr_code} / ${VITHRAM_BANK.swift_code}`)
  const footerY = y
  await graphic('/images/vithram-stamp.png', right - 31, footerY - 15, 15, 15)
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.7)
  pdf.text('For Vithram India', right, footerY - 15, {align:'right'})
  pdf.text('Authorised Signatory', right, footerY + 3, {align:'right'})
  pdf.save(filename)
}
