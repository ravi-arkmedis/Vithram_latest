'use client'

import type { SalesQuotationData } from '@/components/screens/production/SalesQuotationSheet'
import { computeQuotation, isBlankRow } from '@/lib/sales-quotation-calc'
import { VITHRAM_BANK, VITHRAM_COMPANY } from '@/lib/constants/vithram-company'
import { pdfThreeColumnParties, pdfTwoColumnDetails, pdfSmallLogo, pdfSideBySideSummary } from '@/lib/document-pdf-layout'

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
  const structured = calc.structured
  const interstate = calc.interstate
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
  await pdfSmallLogo(pdf, M, y - 5, 11, 11)
  pdf.setTextColor(23, 49, 76); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(13)
  pdf.text('Sales Quotation', R, y, { align: 'right' })
  y += 5
  pdf.setFontSize(9); pdf.text(plain(data.sq_number), R, y, { align: 'right' }); y += 4
  pdf.setTextColor(0)
  y += 2
  rule()
  // Follow the saved SalesQuotationSheet preview: parties first, then SQ Details.
  y = pdfThreeColumnParties(pdf, [
    { title: 'Supplier Details', values: [data.supplier_name, data.supplier_address, data.supplier_contact_person && `Contact: ${data.supplier_contact_person}`, data.supplier_contact_no && `Phone: ${data.supplier_contact_no}`, data.supplier_email, data.supplier_gstin && `GSTIN: ${data.supplier_gstin}`] },
    { title: 'Buyer Details', values: [data.buyer_name, data.buyer_address, data.buyer_contact_person && `Contact: ${data.buyer_contact_person}`, data.buyer_contact_no && `Phone: ${data.buyer_contact_no}`, data.buyer_email, data.buyer_gstin && `GSTIN: ${data.buyer_gstin}`, data.buyer_place_of_supply && `Place: ${data.buyer_place_of_supply}`, data.buyer_kind_attention && `Kind Attention: ${data.buyer_kind_attention}`] },
    { title: 'Delivery Location', values: [data.delivery_name, data.delivery_address, data.delivery_gstin && `GSTIN: ${data.delivery_gstin}`] },
  ], y, { left: M, right: R })
  heading('SQ Details')
  y = pdfTwoColumnDetails(pdf, [
    ['SQ Number', data.sq_number], ['SQ Date', data.sq_date],
    ['Delivery/dispatch Date', data.delivery_date], ['Amendment', data.amendment || '0'],
    ['Enquiry No', data.enquiry_no], ['Enquiry Date', data.enquiry_date],
    ['No of Items', data.no_of_items], ['Total Amount', data.total_amount],
    ...(structured ? [
      ['Tax Type', data.tax_type], ['Discount Type', data.discount_type],
      ...(data.discount_type ? [
        [data.discount_type === 'percentage' ? 'Discount (%)' : 'Discount Amount', data.discount_value],
        ['Discount Applied', money(calc.discountAmount)],
      ] as [string, unknown][] : []),
    ] as [string, unknown][] : []),
  ], y, { left: M, right: R })
  const rows = data.rows.map((row, index) => ({ row, totals: calc.rows[index] })).filter(({ row }) => !isBlankRow(row))
  const head = [[
    '#', 'Description', 'HSN/SAC Code', 'Delivery Date', 'Quantity', 'Unit', 'Rate',
    structured ? 'Amount' : 'Taxable Amount',
    ...(interstate ? ['IGST'] : ['CGST', 'SGST']), 'Total',
  ]]
  const body = rows.map(({ row, totals }, index) => [
    String(index + 1), [row.description, row.item_id && `Item ID: ${row.item_id}`, row.comments && `Comments: ${row.comments}`].filter(Boolean).join('\n'),
    plain(row.hsn_code), plain(row.delivery_date), plain(row.quantity), plain(row.unit), plain(row.rate),
    `${totals.taxable.toFixed(2)}${structured && totals.discountShare > 0 ? `\nLess disc: ${totals.discountShare.toFixed(2)}\nTaxable: ${totals.afterDiscount.toFixed(2)}` : ''}`,
    ...(interstate ? [`${row.igst_rate || 0}%\n${totals.igstAmount.toFixed(2)}`] : [
      `${row.cgst_rate || 0}%\n${totals.cgstAmount.toFixed(2)}`,
      `${row.sgst_rate || 0}%\n${totals.sgstAmount.toFixed(2)}`,
    ]), totals.total.toFixed(2),
  ])
  autoTable(pdf, {
    startY: y, head, body,
    showHead: 'everyPage',
    margin: { left: M, right: M, top: 13, bottom: 13 },
    styles: { font: 'helvetica', fontSize: interstate ? 6.2 : 6, cellPadding: 1.2, overflow: 'linebreak', valign: 'middle', lineWidth: .1, lineColor: [175, 185, 197] },
    headStyles: { fillColor: [230, 238, 248], textColor: [28, 45, 67], fontStyle: 'bold' },
    columnStyles: interstate ? { 0: {cellWidth:7}, 1:{cellWidth:47}, 2:{cellWidth:17}, 3:{cellWidth:20}, 4:{cellWidth:13}, 5:{cellWidth:11}, 6:{cellWidth:15}, 7:{cellWidth:22}, 8:{cellWidth:21}, 9:{cellWidth:15} } : { 0:{cellWidth:7}, 1:{cellWidth:42}, 2:{cellWidth:16}, 3:{cellWidth:19}, 4:{cellWidth:12}, 5:{cellWidth:10}, 6:{cellWidth:14}, 7:{cellWidth:20}, 8:{cellWidth:17}, 9:{cellWidth:17}, 10:{cellWidth:14} },
    theme: 'grid',
  })
  y = ((pdf as typeof pdf & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 5
  // The preview combines amount in words on the left and taxes/totals on the right.
  const amountRows: [string, unknown][] = [
    ['CGST', money(calc.cgstTotal)], ['SGST', money(calc.sgstTotal)],
    ['IGST', money(calc.igstTotal)], ['Cess', money(calc.cessTotal)],
    [structured ? 'Product/Component Subtotal' : 'Total (before Tax)', money(calc.subtotal)],
    ['Discount', money(-calc.discountAmount)],
  ]
  if (structured) amountRows.push(
    ['Taxable Amount After Discount', money(calc.taxableAfterDiscount)],
    ['Packing Charges', money(calc.packing.amount)],
    ['Freight Charges', money(calc.freight.amount)],
    ['Total Taxable Amount', money(calc.totalTaxable)],
  )
  amountRows.push(
    ['Total Tax', money(calc.cgstTotal + calc.sgstTotal + calc.igstTotal + calc.cessTotal)],
    ['Total (after Tax)', money(calc.grandTotalBeforeRoundOff)],
  )
  if (structured && calc.roundOffMode !== 'none') amountRows.push(['Round Off', money(calc.roundOffAdjustment)])
  amountRows.push(['Grand Total', money(calc.grandTotal)])
  y = pdfSideBySideSummary(pdf, y, [
    ['SQ Amount', structured ? calc.words.total : data.sq_amount_words],
    ['CGST (words)', structured ? calc.words.cgst : data.cgst_words],
    ['SGST (words)', structured ? calc.words.sgst : data.sgst_words],
  ], amountRows, { left: M, right: R })
  if (data.transit_insurance) paragraph('Transit Insurance', data.transit_insurance)
  if (data.comments) paragraph('Comments', data.comments)
  if (data.attachments?.length) paragraph('Attachments', data.attachments.map(a => a.name).join(', '))
  ensure(7)
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8)
  pdf.text('For Vithram India', R, y + 2, { align: 'right' }); y += 6
  paragraph('Payment Terms', data.payment_terms_footer || data.payment_terms)
  if (data.terms_and_conditions) paragraph('Terms And Conditions', data.terms_and_conditions)
  heading('Bank Details')
  paragraph('Bank Name', VITHRAM_BANK.bank_name)
  paragraph('A/C Name', VITHRAM_BANK.ac_name)
  paragraph('A/C Number', VITHRAM_BANK.ac_number)
  paragraph('Branch', VITHRAM_BANK.branch)
  paragraph('IFSC Code', VITHRAM_BANK.ifsc_code)
  paragraph('MICR', VITHRAM_BANK.micr_code)
  paragraph('SWIFT Code', VITHRAM_BANK.swift_code)
  ensure(8)
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8)
  pdf.text('Authorised Signatory', R, y + 3, { align: 'right' })
  pdf.save(filename)
}
