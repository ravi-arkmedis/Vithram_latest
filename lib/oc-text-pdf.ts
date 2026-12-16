'use client'

import { VITHRAM_COMPANY, VITHRAM_BANK } from '@/lib/constants/vithram-company'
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
  try {
    const res = await fetch('/images/vithram-logo.png')
    if (res.ok) {
      const logo = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error)
        res.blob().then(blob => reader.readAsDataURL(blob)).catch(reject)
      })
      pdf.addImage(logo, 'PNG', M, y - 5, 11, 11)
    }
  } catch { /* logo is optional; business text stays complete */ }
  pdf.setTextColor(25, 48, 76); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(12)
  pdf.text('ORDER CONFIRMATION', M + 15, y)
  pdf.setFontSize(8); pdf.text(number, R, y, { align: 'right' }); y += 6
  pdf.setTextColor(0); pdf.setFontSize(9); pdf.text(VITHRAM_COMPANY.name, M, y); y += 4
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7.2)
  const company = pdf.splitTextToSize(VITHRAM_COMPANY.address.replace(/\n/g, ', '), W) as string[]
  pdf.text(company, M, y); y += company.length * 3.2 + 3
  rule()
  section('SUPPLIER / BUYER / DELIVERY')
  const columns = [
    ['Supplier', VITHRAM_COMPANY.name, VITHRAM_COMPANY.address, `GSTIN: ${VITHRAM_COMPANY.gstin}`],
    ['Buyer', order.customer_name, order.billing_address, [order.state, order.pincode].filter(Boolean).join(' - '), `GSTIN: ${order.gst_number || '—'}`],
    ['Delivery', order.shipping_address || order.billing_address, order.country, `Contact: ${order.mobile_number || '—'}`],
  ]
  const CW = (W - 10) / 3
  const wrapped = columns.map(lines => lines.flatMap(line => pdf.splitTextToSize(str(line), CW - 2) as string[]))
  const maxLines = Math.max(...wrapped.map(c => c.length))
  ensure(maxLines * 3.1 + 4)
  wrapped.forEach((lines, i) => {
    const x = M + i * (CW + 5)
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5); pdf.text(lines[0], x, y)
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7); pdf.text(lines.slice(1), x, y + 4)
  })
  y += maxLines * 3.1 + 4; rule()
  section('ORDER DETAILS')
  text('OC Number', number)
  text('OC Amendment', order.oc_amendment_number ?? 0)
  text('OC Date', date(order.created_at))
  text('Delivery / Dispatch Date', date(order.required_delivery_date))
  text('Customer PO Number', order.customer_po_number)
  text('Customer PO Date', date(order.po_date))
  if (order.quotation_number) {
    text('Source Quotation', `${order.quotation_number}, Amendment ${order.quotation_amendment ?? 0}`)
    text('Quotation Date', date(order.quotation_date))
  }
  section('ITEMS')
  const data = items.map((it, idx) => {
    const line = calc?.lines[idx]
    const qty = Number(it.quantity) || 0
    const rate = Number(it.rate) || 0
    const taxable = line ? line.taxableAfterDiscount : qty * rate
    const tax = line ? line.cgstAmount + line.sgstAmount + line.igstAmount : taxable * LEGACY_GST_RATE / 100
    return [String(idx + 1), [it.productCode, it.description || it.productDescription || it.productName, it.comments].filter(Boolean).join('\n'), str(it.hsnCode), `${qty} ${str(it.uom || 'Nos')}`, fmt(rate), fmt(taxable), fmt(tax), fmt(taxable + tax)]
  })
  autoTable(pdf, {
    startY: y,
    head: [['#', 'Item / Description', 'HSN', 'Qty', 'Rate', 'Taxable', 'Tax', 'Total']],
    body: data,
    margin: { left: M, right: 210 - R, top: 14, bottom: 14 },
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 7, cellPadding: 1.6, overflow: 'linebreak', lineWidth: 0.1, lineColor: [185, 193, 201] },
    headStyles: { fillColor: [230, 238, 248], textColor: [30, 48, 68], fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 8 }, 1: { cellWidth: 55 }, 2: { cellWidth: 18 }, 3: { cellWidth: 18 }, 4: { cellWidth: 20 }, 5: { cellWidth: 22 }, 6: { cellWidth: 18 }, 7: { cellWidth: 27 } },
  })
  y = ((pdf as typeof pdf & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 6
  section('AMOUNTS')
  if (calc) {
    pair('Product / Component Subtotal', fmt(calc.subtotal))
    pair(order.discount_type === 'percentage' ? `Discount (${order.discount_value}%)` : 'Discount (Fixed Amount)', `- ${fmt(calc.discountAmount)}`)
    pair('Taxable After Discount', fmt(calc.taxableAfterDiscount))
    if (calc.packing.amount) pair('Packing Charges', fmt(calc.packing.amount))
    if (calc.freight.amount) pair('Freight Charges', fmt(calc.freight.amount))
    if (calc.cgstTotal) pair('CGST', fmt(calc.cgstTotal))
    if (calc.sgstTotal) pair('SGST', fmt(calc.sgstTotal))
    if (calc.igstTotal) pair('IGST', fmt(calc.igstTotal))
    if (calc.roundOffAdjustment) pair('Round Off', fmt(calc.roundOffAdjustment))
    pair('Grand Total', fmt(calc.grandTotal))
  } else {
    pair('Grand Total (saved)', fmt(Number(order.total_order_value) || 0))
  }
  section('PAYMENT AND TERMS')
  text('Payment Terms', order.payment_terms)
  text('Credit Days', order.credit_days)
  if (order.special_requirements || order.customer_specifications) text('Comments', order.special_requirements || order.customer_specifications)
  text('Terms And Conditions', 'This is a computer generated document')
  section('BANK DETAILS')
  text('Bank', `${VITHRAM_BANK.bank_name} | ${VITHRAM_BANK.ac_name} | ${VITHRAM_BANK.ac_number}`)
  text('Branch / IFSC', `${VITHRAM_BANK.branch} / ${VITHRAM_BANK.ifsc_code}`)
  ensure(8); pdf.setFontSize(8); pdf.setFont('helvetica', 'bold'); pdf.text('For Vithram India - Authorised Signatory', R, y + 2, { align: 'right' })
  pdf.save(filename)
}
