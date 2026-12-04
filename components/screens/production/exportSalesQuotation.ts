import { type SalesQuotationData } from './SalesQuotationSheet'
import { computeQuotation, isStructuredTaxType } from '@/lib/sales-quotation-calc'
import { VITHRAM_BANK } from '@/lib/constants/vithram-company'

function num(v: string): number {
  const n = Number.parseFloat(v)
  return Number.isFinite(n) ? n : 0
}

/**
 * Downloads a saved "Sales Quotation" as an .xlsx file, laid out to
 * mirror the printed form: header with SQ number, Supplier/Buyer/
 * Delivery Location blocks, SQ Details, the line-items table (with
 * Taxable/CGST/SGST/Total amounts derived from quantity, rate and the
 * tax rates), amount-in-words lines, the tax summary, Comments, and the
 * footer with Bank Details and Authorised Signatory.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportSalesQuotationToExcel(data: SalesQuotationData) {
  const { utils, writeFile } = await import('xlsx')
  const structured = isStructuredTaxType(data.tax_type)
  const interstate = data.tax_type === 'interstate'
  const calc = computeQuotation(data)

  const computedRows = data.rows.map((row) => {
    const quantity = num(row.quantity)
    const rate = num(row.rate)
    const taxable = quantity * rate
    const cgstAmount = taxable * (num(row.cgst_rate) / 100)
    const sgstAmount = taxable * (num(row.sgst_rate) / 100)
    return { taxable, cgstAmount, sgstAmount, total: taxable + cgstAmount + sgstAmount }
  })
  const totalBeforeTax = computedRows.reduce((s, r) => s + r.taxable, 0)
  const cgstTotal = computedRows.reduce((s, r) => s + r.cgstAmount, 0)
  const sgstTotal = computedRows.reduce((s, r) => s + r.sgstAmount, 0)
  const igstTotal = num(data.igst_total)
  const cessTotal = num(data.cess_total)
  const totalTax = cgstTotal + sgstTotal + igstTotal + cessTotal
  const totalAfterTax = totalBeforeTax + totalTax

  const supplierLines = [
    data.supplier_name,
    data.supplier_address,
    data.supplier_contact_person && `Contact Person: ${data.supplier_contact_person}`,
    data.supplier_email && `Email: ${data.supplier_email}`,
    data.supplier_contact_no && `Contact No: ${data.supplier_contact_no}`,
    data.supplier_gstin && `GSTIN: ${data.supplier_gstin}`,
  ].filter(Boolean).join('\n')
  const buyerLines = [
    data.buyer_name,
    data.buyer_address,
    data.buyer_contact_person && `Contact Person: ${data.buyer_contact_person}`,
    data.buyer_email && `Email: ${data.buyer_email}`,
    data.buyer_contact_no && `Contact No: ${data.buyer_contact_no}`,
    data.buyer_gstin && `GSTIN: ${data.buyer_gstin}`,
    data.buyer_place_of_supply && `Place of Supply: ${data.buyer_place_of_supply}`,
    data.buyer_kind_attention && `Kind Attention: ${data.buyer_kind_attention}`,
  ].filter(Boolean).join('\n')
  const deliveryLines = [
    data.delivery_name,
    data.delivery_address,
    data.delivery_gstin && `GSTIN: ${data.delivery_gstin}`,
  ].filter(Boolean).join('\n')

  const aoa: (string | number)[][] = [
    ['Sales Quotation', '', '', '', '', '', '', '', data.sq_number],
    [],
    ['Supplier Details', '', '', 'Buyer Details', '', '', 'Delivery Location', '', ''],
    [supplierLines, '', '', buyerLines, '', '', deliveryLines, '', ''],
    [],
    ['SQ Number', data.sq_number, '', 'SQ Date', data.sq_date, '', '', '', ''],
    ['Delivery/dispatch Date', data.delivery_date, '', 'Amendment', data.amendment, '', '', '', ''],
    ['Enquiry No', data.enquiry_no, '', 'Enquiry Date', data.enquiry_date, '', '', '', ''],
    ['No of Items', data.no_of_items, '', 'Total Amount', data.total_amount, '', '', '', ''],
    [],
    structured
      ? interstate
        ? ['#', 'Type', 'Description', 'Item ID', 'HSN/SAC Code', 'Delivery Date', 'Quantity', 'Unit', 'Rate', 'Amount', 'Amount After Discount', 'IGST Rate', 'IGST Amount', 'Total', 'Comments']
        : ['#', 'Type', 'Description', 'Item ID', 'HSN/SAC Code', 'Delivery Date', 'Quantity', 'Unit', 'Rate', 'Amount', 'Amount After Discount', 'CGST Rate', 'CGST Amount', 'SGST Rate', 'SGST Amount', 'Total', 'Comments']
      : ['#', 'Description', 'Item ID', 'HSN/SAC Code', 'Delivery Date', 'Quantity', 'Unit', 'Rate', 'Taxable Amount', 'CGST Rate', 'CGST Amount', 'SGST Rate', 'SGST Amount', 'Total'],
  ]

  data.rows.forEach((row, i) => {
    const c = computedRows[i]
    if (structured) {
      const sc = calc.rows[i]
      // Blank rows are skipped by the calculation's item count; keep them out of the file too.
      if (!row.description && !row.master_id && !row.quantity && !row.rate) return
      const typeLabel = row.line_type === 'component' ? 'Component' : 'Product'
      const common = [i + 1, typeLabel, row.description, row.item_id, row.hsn_code, row.delivery_date, row.quantity, row.unit, row.rate, Number(sc.taxable.toFixed(2)), Number(sc.afterDiscount.toFixed(2))]
      aoa.push(
        interstate
          ? [...common, row.igst_rate ?? '', Number(sc.igstAmount.toFixed(2)), Number(sc.total.toFixed(2)), row.comments ?? '']
          : [...common, row.cgst_rate, Number(sc.cgstAmount.toFixed(2)), row.sgst_rate, Number(sc.sgstAmount.toFixed(2)), Number(sc.total.toFixed(2)), row.comments ?? ''],
      )
      return
    }
    aoa.push([
      i + 1,
      row.description,
      row.item_id,
      row.hsn_code,
      row.delivery_date,
      row.quantity,
      row.unit,
      row.rate,
      Number(c.taxable.toFixed(2)),
      row.cgst_rate,
      Number(c.cgstAmount.toFixed(2)),
      row.sgst_rate,
      Number(c.sgstAmount.toFixed(2)),
      Number(c.total.toFixed(2)),
    ])
  })

  aoa.push([])
  if (structured) {
    const f = (n: number) => Number(n.toFixed(2))
    aoa.push(['Extra Charges'])
    aoa.push(interstate ? ['Charge', 'Amount', 'GST Rate %', 'IGST'] : ['Charge', 'Amount', 'GST Rate %', 'CGST', 'SGST'])
    for (const [name, ch] of [['Packing Charges', calc.packing], ['Freight Charges', calc.freight]] as const) {
      aoa.push(
        interstate
          ? [name, f(ch.amount), ch.rate, f(ch.igstAmount)]
          : [name, f(ch.amount), ch.rate, f(ch.cgstAmount), f(ch.sgstAmount)],
      )
    }
    aoa.push([])
    aoa.push(['SQ Amount (words)', calc.words.total])
    if (interstate) {
      aoa.push(['IGST (words)', calc.words.igst])
    } else {
      aoa.push(['CGST (words)', calc.words.cgst])
      aoa.push(['SGST (words)', calc.words.sgst])
    }
    aoa.push([])
    aoa.push(['Product/Component Subtotal', f(calc.subtotal)])
    aoa.push(['Quotation Discount', f(calc.discountAmount)])
    aoa.push(['Taxable Amount After Discount', f(calc.taxableAfterDiscount)])
    aoa.push(['Packing Charges', f(calc.packing.amount)])
    aoa.push(['Freight Charges', f(calc.freight.amount)])
    aoa.push(['Total Taxable Amount', f(calc.totalTaxable)])
    if (interstate) aoa.push(['IGST', f(calc.igstTotal)])
    else aoa.push(['CGST', f(calc.cgstTotal), 'SGST', f(calc.sgstTotal)])
    aoa.push(['Cess', f(calc.cessTotal)])
    if (calc.roundOffMode !== 'none') {
      aoa.push(['Total (before Round Off)', f(calc.grandTotalBeforeRoundOff)])
      aoa.push(['Round Off', f(calc.roundOffAdjustment)])
    }
    aoa.push(['Grand Total', f(calc.grandTotal)])
    aoa.push([])
  } else {
  aoa.push(['SQ Amount (words)', data.sq_amount_words])
  aoa.push(['CGST (words)', data.cgst_words])
  aoa.push(['SGST (words)', data.sgst_words])
  aoa.push([])
  aoa.push(['CGST', Number(cgstTotal.toFixed(2)), 'SGST', Number(sgstTotal.toFixed(2)), 'IGST', Number(igstTotal.toFixed(2)), 'Cess', Number(cessTotal.toFixed(2))])
  aoa.push(['Total (before Tax)', Number(totalBeforeTax.toFixed(2))])
  aoa.push(['Total Tax', Number(totalTax.toFixed(2))])
  aoa.push(['Total (after Tax)', Number(totalAfterTax.toFixed(2))])
  aoa.push(['Grand Total', Number(totalAfterTax.toFixed(2))])
  aoa.push([])
  }
  aoa.push(['Transit Insurance', data.transit_insurance ?? ''])
  aoa.push(['Comments', data.comments])
  aoa.push([])
  aoa.push(['Payment Terms', data.payment_terms_footer])
  aoa.push(['Terms And Conditions', data.terms_and_conditions])
  aoa.push([])
  aoa.push(['Bank Name', VITHRAM_BANK.bank_name, 'A/C Name', VITHRAM_BANK.ac_name, 'A/C Number', VITHRAM_BANK.ac_number])
  aoa.push(['Branch', VITHRAM_BANK.branch, 'IFSC Code', VITHRAM_BANK.ifsc_code, 'MICR', VITHRAM_BANK.micr_code])
  aoa.push(['SWIFT Code', VITHRAM_BANK.swift_code])
  if (data.attachments && data.attachments.length > 0) {
    aoa.push([])
    aoa.push(['Attachments', data.attachments.map((a) => a.name).join(', ')])
  }

  const sheet = utils.aoa_to_sheet(aoa)
  sheet['!cols'] = [
    { wch: 20 }, { wch: 20 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 10 }, { wch: 8 }, { wch: 10 }, { wch: 14 }, { wch: 10 }, { wch: 14 }, { wch: 10 }, { wch: 14 }, { wch: 14 },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Sales Quotation')

  const safeTitle = (data.sq_number || data.title || 'sales-quotation').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `Sales-Quotation-${safeTitle || 'quote'}.xlsx`)
}
