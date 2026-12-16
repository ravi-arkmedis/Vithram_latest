'use client'

import type { SalesQuotationData } from '@/components/screens/production/SalesQuotationSheet'
import { computeQuotation, isBlankRow } from '@/lib/sales-quotation-calc'
import { VITHRAM_BANK, VITHRAM_COMPANY } from '@/lib/constants/vithram-company'

/**
 * Real PDF text and vector table rules, not a raster screenshot.
 * Uses the SAVED quotation record supplied by the view/history page, so an
 * older amendment is never silently replaced by the latest amendment.
 */
export async function downloadSalesQuotationTextPdf(data: SalesQuotationData, filename: string): Promise<void> {
  const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ])
  const pdf = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
  pdf.setProperties({ title: `Sales Quotation ${data.sq_number} Amendment ${data.amendment || '0'}`, subject: 'Sales Quotation' })
  const W = 210, M = 11, R = W - M, printable = W - 2 * M
  let y = 13
  const calc = computeQuotation(data)
  const money = (v: number) => `INR ${v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const plain = (v: unknown) => String(v ?? '').replace(/\r/g, '').replace(/\u20b9/g, 'INR ').trim() || '—'
  const rule = () => { pdf.setDrawColor(180); pdf.line(M, y, R, y); y += 3 }
  const ensure = (height: number) => {
    if (y + height > 282) { pdf.addPage(); y = 13 }
  }
  const paragraph = (label: string, value: unknown, width = printable, size = 8) => {
    const text = `${label}: ${plain(value)}`
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(size)
    const lines = pdf.splitTextToSize(text, width) as string[]
    ensure(lines.length * 3.5 + 1)
    pdf.text(lines, M, y)
    y += lines.length * 3.5 + 1
  }
  const heading = (name: string) => {
    ensure(8); pdf.setFillColor(235, 241, 248); pdf.rect(M, y - 3.2, printable, 5.8, 'F')
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8.4); pdf.setTextColor(24, 45, 72)
    pdf.text(name, M + 2, y + .4); pdf.setTextColor(0); y += 6.5
  }

  // Compact original document hierarchy: company, quotation identification,
  // parties, order metadata, item table, money breakdown, terms and footer.
  // Only the logo is raster; all business text and tables remain true PDF text.
  try {
    const response = await fetch('/images/vithram-logo.png')
    if (response.ok) {
      const bytes = await response.blob()
      const logo = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(bytes)
      })
      pdf.addImage(logo, 'PNG', M, y - 5, 11, 11)
    }
  } catch { /* retain readable header if logo request fails */ }
  pdf.setTextColor(23, 49, 76); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(13)
  pdf.text('SALES QUOTATION', M + 15, y)
  pdf.setFontSize(9); pdf.text(plain(data.sq_number), R, y, { align: 'right' }); y += 5
  pdf.setTextColor(0); pdf.setFontSize(9)
  pdf.text(VITHRAM_COMPANY.name, M, y); y += 4
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7)
  const companyLines = pdf.splitTextToSize(VITHRAM_COMPANY.address.replace(/\n/g, ', '), printable) as string[]
  pdf.text(companyLines, M, y); y += companyLines.length * 3 + 2
  rule()
  heading('SUPPLIER  /  BUYER  /  DELIVERY')
  const partyColumnWidth = (printable - 8) / 3
  const parties: Array<[string, string[]]> = [
    ['Supplier', [data.supplier_name, data.supplier_address, data.supplier_contact_person && `Contact: ${data.supplier_contact_person}`, data.supplier_contact_no && `Phone: ${data.supplier_contact_no}`, data.supplier_email, data.supplier_gstin && `GSTIN: ${data.supplier_gstin}`].filter(Boolean)],
    ['Buyer', [data.buyer_name, data.buyer_address, data.buyer_contact_person && `Contact: ${data.buyer_contact_person}`, data.buyer_contact_no && `Phone: ${data.buyer_contact_no}`, data.buyer_email, data.buyer_gstin && `GSTIN: ${data.buyer_gstin}`, data.buyer_place_of_supply && `Place: ${data.buyer_place_of_supply}`, data.buyer_kind_attention && `Attention: ${data.buyer_kind_attention}`].filter(Boolean)],
    ['Delivery', [data.delivery_name, data.delivery_address, data.delivery_gstin && `GSTIN: ${data.delivery_gstin}`].filter(Boolean)],
  ]
  const wrapped = parties.map(([name, lines]) => ({
    name, lines: lines.flatMap(line => pdf.splitTextToSize(plain(line), partyColumnWidth - 2) as string[]),
  }))
  const partyHeight = Math.max(...wrapped.map(p => p.lines.length), 2) * 3.2 + 7
  ensure(partyHeight)
  wrapped.forEach((p, i) => {
    const x = M + i * (partyColumnWidth + 4)
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8); pdf.text(p.name, x, y)
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7)
    pdf.text(p.lines, x, y + 4)
  })
  y += partyHeight; rule()
  heading('QUOTATION DETAILS')
  const details = [
    [`SQ Date: ${plain(data.sq_date)}`, `Amendment: ${plain(data.amendment || '0')}`],
    [`Enquiry No: ${plain(data.enquiry_no)}`, `Enquiry Date: ${plain(data.enquiry_date)}`],
    [`Delivery Date: ${plain(data.delivery_date)}`, `Payment Terms: ${plain(data.payment_terms)}`],
  ]
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7.6)
  for (const [l, r] of details) {
    ensure(4); pdf.text(pdf.splitTextToSize(l, 90)[0], M + 1, y)
    pdf.text(pdf.splitTextToSize(r, 90)[0], M + 98, y); y += 4
  }
  y += 1
  heading('LINE ITEMS')
  const structured = calc.structured
  const interstate = calc.interstate
  const rows = data.rows.map((row, index) => ({ row, totals: calc.rows[index] })).filter(({ row }) => !isBlankRow(row))
  const head = [['#', 'Description / Item', 'HSN', 'Delivery', 'Qty', 'UOM', 'Rate', structured ? 'After Disc.' : 'Amount', interstate ? 'IGST' : 'GST', 'Total']]
  const body = rows.map(({ row, totals }, index) => [
    String(index + 1), [row.description, row.item_id && `ID: ${row.item_id}`, row.comments].filter(Boolean).join('\n'), plain(row.hsn_code), plain(row.delivery_date),
    plain(row.quantity), plain(row.unit), plain(row.rate),
    (structured ? totals.afterDiscount : totals.taxable).toFixed(2),
    (interstate ? totals.igstAmount : totals.cgstAmount + totals.sgstAmount).toFixed(2), totals.total.toFixed(2),
  ])
  autoTable(pdf, {
    startY: y, head, body,
    margin: { left: M, right: M, top: 13, bottom: 13 },
    styles: { font: 'helvetica', fontSize: 6.7, cellPadding: 1.4, overflow: 'linebreak', valign: 'middle', lineWidth: .1, lineColor: [175, 185, 197] },
    headStyles: { fillColor: [230, 238, 248], textColor: [28, 45, 67], fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 7 }, 1: { cellWidth: 50 }, 2: { cellWidth: 15 }, 3: { cellWidth: 19 }, 4: { cellWidth: 12 }, 5: { cellWidth: 12 }, 6: { cellWidth: 18 }, 7: { cellWidth: 20 }, 8: { cellWidth: 17 }, 9: { cellWidth: 18 } },
    theme: 'grid',
  })
  y = ((pdf as typeof pdf & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 5
  heading('AMOUNTS')
  const amounts: Array<[string, number]> = [
    ['Subtotal', calc.subtotal],
    ['Quotation Discount', -calc.discountAmount],
  ]
  if (structured) amounts.push(['Taxable After Discount', calc.taxableAfterDiscount])
  if (structured && calc.packing.amount) amounts.push(['Packing Charges', calc.packing.amount])
  if (structured && calc.freight.amount) amounts.push(['Freight Charges', calc.freight.amount])
  amounts.push(['CGST', calc.cgstTotal], ['SGST', calc.sgstTotal], ['IGST', calc.igstTotal], ['Cess', calc.cessTotal])
  if (calc.roundOffMode !== 'none') amounts.push(['Round Off', calc.roundOffAdjustment])
  amounts.push(['Grand Total', calc.grandTotal])
  for (const [label, value] of amounts) {
    // Don't waste space on empty tax rows, but always show discount and Grand Total.
    if (value === 0 && !['Quotation Discount', 'Grand Total'].includes(label)) continue
    ensure(4)
    pdf.setFont('helvetica', label === 'Grand Total' ? 'bold' : 'normal'); pdf.setFontSize(label === 'Grand Total' ? 9 : 7.6)
    pdf.text(label, M + 2, y); pdf.text(money(value), R - 2, y, { align: 'right' }); y += label === 'Grand Total' ? 5 : 4
  }
  y += 1
  paragraph('SQ Amount (words)', structured ? calc.words.total : data.sq_amount_words, printable, 7.3)
  if (data.transit_insurance) paragraph('Transit Insurance', data.transit_insurance)
  if (data.comments) paragraph('Comments', data.comments)
  if (data.payment_terms_footer) paragraph('Payment Terms', data.payment_terms_footer)
  if (data.terms_and_conditions) paragraph('Terms and Conditions', data.terms_and_conditions)
  if (data.attachments?.length) paragraph('Attachments', data.attachments.map(a => a.name).join(', '))
  heading('BANK DETAILS')
  paragraph('Bank', `${VITHRAM_BANK.bank_name} | Account: ${VITHRAM_BANK.ac_name} | No: ${VITHRAM_BANK.ac_number} | Branch: ${VITHRAM_BANK.branch}`)
  paragraph('IFSC / MICR / SWIFT', `${VITHRAM_BANK.ifsc_code} / ${VITHRAM_BANK.micr_code} / ${VITHRAM_BANK.swift_code}`)
  ensure(10); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); pdf.text('For Vithram India', R, y + 3, { align: 'right' })
  pdf.save(filename)
}
