'use client'

import { VITHRAM_COMPANY, VITHRAM_BANK } from '@/lib/constants/vithram-company'
import { pdfThreeColumnParties, pdfTwoColumnDetails, pdfBankAndSignatory, pdfSmallLogo, pdfSideBySideSummary } from '@/lib/document-pdf-layout'
import { buildOcCalc, LEGACY_GST_RATE, type OcOrder } from '@/components/screens/oc-list/ocListHelpers'

/** Render the exact saved OC amendment as genuine PDF text and table cells. */
export async function downloadOcTextPdf(order: OcOrder, filename: string): Promise<void> {
  const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'), import('jspdf-autotable'),
  ])
  const pdf = new JsPDF({ orientation: 'portrait', format: 'a4', unit: 'mm', compress: true })
  const M = 12, R = 198, W = R - M
  let y = 13
  const calc = buildOcCalc(order)
  const items = (Array.isArray(order.line_items) ? order.line_items : []) as Record<string, any>[]
  const number = String(order.order_number || order.id || '')
  const fmt = (n: number) => `INR ${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const str = (v: unknown) => String(v ?? '').replace(/\u20b9/g, 'INR ').trim() || '—'
  const date = (v: unknown) => {
    if (!v) return '—'
    const d = new Date(String(v))
    return Number.isNaN(d.valueOf()) ? str(v) : d.toLocaleDateString('en-GB')
  }
  const ensure = (h: number) => { if (y + h > 281) { pdf.addPage(); y = 14 } }
  const rule = () => { pdf.setDrawColor(190, 200, 210); pdf.line(M, y, R, y); y += 4 }
  const section = (v: string) => {
    ensure(8); pdf.setFillColor(236, 242, 249); pdf.rect(M, y - 3, W, 6.5, 'F')
    pdf.setTextColor(25, 48, 76); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8)
    pdf.text(v, M + 2, y + 1); pdf.setTextColor(0); y += 8
  }
  const text = (label: string, value: unknown, size = 8) => {
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(size)
    const lines = pdf.splitTextToSize(`${label}: ${str(value)}`, W - 2) as string[]
    ensure(lines.length * 3.8 + 1); pdf.text(lines, M + 1, y); y += lines.length * 3.8 + 1
  }
  const pair = (label: string, value: unknown) => {
    ensure(4.5); pdf.setFontSize(8); pdf.setFont('helvetica', 'normal'); pdf.text(label, M + 2, y)
    pdf.setFont('helvetica', 'bold'); pdf.text(str(value), R - 2, y, { align: 'right' }); y += 4.5
  }
  pdf.setProperties({ title: `Order Confirmation ${number} Amendment ${order.oc_amendment_number ?? 0}`, subject: 'Order Confirmation' })
  await pdfSmallLogo(pdf, R - 11, y - 5, 11, 11)
  pdf.setTextColor(25, 48, 76); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(12)
  pdf.text('Order Confirmation', M, y)
  y += 6
  pdf.setTextColor(0)
  y += 2
  rule()
  // Match OcDocumentSheet: three party columns before the saved OC Details grid.
  y = pdfThreeColumnParties(pdf, [
    { title: 'Name and Address of Supplier', values: [VITHRAM_COMPANY.name, VITHRAM_COMPANY.address, 'Contact Person: V Support Vithram', 'Email: vsupport@vithram.com', `GSTIN: ${VITHRAM_COMPANY.gstin}`, 'Contact No: 9788747541'] },
    { title: 'Name and Address of Buyer', values: [order.customer_name, order.billing_address, [order.state, order.pincode].filter(Boolean).join(' - '), order.country, `Email: ${order.email || ''}`, `Contact No: ${order.mobile_number || ''}`, `GSTIN: ${order.gst_number || ''}`] },
    { title: 'Shipping Details', values: ['Primary Delivery Address', order.shipping_address || order.billing_address, [order.state, order.pincode].filter(Boolean).join(' - '), order.country, `GSTIN: ${order.gst_number || ''}`] },
  ], y, { left: M, right: R })
  section('OC Details')
  y = pdfTwoColumnDetails(pdf, [
    ['OC Number', number], ['OC Date', date(order.created_at)],
    ['Delivery/Dispatch Date', date(order.required_delivery_date)], ['OC Amendment', order.oc_amendment_number ?? 0],
    ['PO Number', order.customer_po_number], ['PO Date', date(order.po_date)],
    ...(order.quotation_number ? [
      ['Quotation Number', order.quotation_number],
      ['Quotation Amendment No', order.quotation_amendment ?? 0],
      ['Quotation Date', date(order.quotation_date)],
    ] as [string, unknown][] : []),
    ['No of Items', items.length], ['OC Amount', fmt(calc ? calc.grandTotal : Number(order.total_order_value) || 0)],
    ['Payment Terms', order.payment_terms],
  ], y, { left: M, right: R })
  const interstate = calc ? calc.interstate : (order.state || '').trim().toLowerCase() !== 'tamil nadu'
  const data = items.map((it, idx) => {
    const line = calc?.lines[idx]
    const qty = Number(it.quantity) || 0
    const rate = Number(it.rate) || 0
    const taxable = line ? line.taxableAfterDiscount : qty * rate
    const tax = line ? line.cgstAmount + line.sgstAmount + line.igstAmount : taxable * LEGACY_GST_RATE / 100
    const taxRate = calc ? (interstate ? Number(it.igstRate) || 0 : (Number(it.cgstRate) || 0) + (Number(it.sgstRate) || 0)) : LEGACY_GST_RATE
    return [String(idx + 1), [it.productCode, it.description || it.productDescription || it.productName, it.comments && `Comments: ${it.comments}`].filter(Boolean).join('\n'), str(it.hsnCode), `${qty} ${str(it.uom || 'Nos')}`, fmt(rate), fmt(taxable), `${taxRate}% · ${fmt(tax)}`, fmt(taxable + tax)]
  })
  autoTable(pdf, {
    startY: y,
    head: [['#', 'Description', 'HSN/SAC Code', 'Quantity', 'Rate', 'Taxable Amount', interstate ? 'IGST' : 'CGST + SGST', 'Total']],
    body: data,
    margin: { left: M, right: 210 - R, top: 14, bottom: 14 },
    theme: 'grid',
    showHead: 'everyPage',
    styles: { font: 'helvetica', fontSize: 7, cellPadding: 1.6, overflow: 'linebreak', lineWidth: 0.1, lineColor: [185, 193, 201] },
    headStyles: { fillColor: [230, 238, 248], textColor: [30, 48, 68], fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 8 }, 1: { cellWidth: 55 }, 2: { cellWidth: 18 }, 3: { cellWidth: 18 }, 4: { cellWidth: 20 }, 5: { cellWidth: 22 }, 6: { cellWidth: 18 }, 7: { cellWidth: 27 } },
  })
  y = ((pdf as typeof pdf & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 6
  // Preview puts OC Amount-in-words alongside the summary (never before the item table).
  if (calc) {
    const rightRows: [string, unknown][] = [
      ['Product/Component Subtotal', fmt(calc.subtotal)],
      [order.discount_type === 'percentage' ? `Discount (${order.discount_value}%)` : order.discount_type === 'fixed' ? 'Discount (Fixed Amount)' : 'Discount', `- ${fmt(calc.discountAmount)}`],
      ['Taxable After Discount', fmt(calc.taxableAfterDiscount)],
      ['Packing Charges', fmt(calc.packing.amount)], ['Freight Charges', fmt(calc.freight.amount)],
      ['Total Taxable Amount', fmt(calc.totalTaxable)],
      ...(interstate ? [['IGST', fmt(calc.igstTotal)]] as [string, unknown][] : [
        ['CGST', fmt(calc.cgstTotal)], ['SGST', fmt(calc.sgstTotal)],
      ] as [string, unknown][]),
      ['Total Before Round Off', fmt(calc.grandTotalBeforeRoundOff)],
      ['Round-off Adjustment', `${calc.roundOffAdjustment < 0 ? '-' : calc.roundOffAdjustment > 0 ? '+' : ''}${fmt(Math.abs(calc.roundOffAdjustment))}`],
      ['Grand Total', fmt(calc.grandTotal)],
    ]
    y = pdfSideBySideSummary(pdf, y, [
      ['OC Amount', calc.words.total],
      [interstate ? 'IGST (words)' : 'CGST (words)', interstate ? calc.words.igst : calc.words.cgst],
      ...(!interstate ? [['SGST (words)', calc.words.sgst]] as [string, unknown][] : []),
    ], rightRows, { left: M, right: R })
  } else {
    pair('Grand Total', fmt(Number(order.total_order_value) || 0))
  }
  if (order.special_requirements || order.customer_specifications) text('Comments', order.special_requirements || order.customer_specifications)
  section('PAYMENT TERMS')
  text('Payment Terms', order.payment_terms)
  if (order.credit_days !== null && order.credit_days !== undefined) text('Credit Days', order.credit_days)
  section('TERMS AND CONDITIONS')
  text('Terms And Conditions', 'This is a computer generated document')
  y = await pdfBankAndSignatory(pdf, y + 2, VITHRAM_BANK, { left: M, right: R })
  pdf.save(filename)
}
