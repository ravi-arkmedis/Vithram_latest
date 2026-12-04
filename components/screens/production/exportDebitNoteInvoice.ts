import type { DebitNoteInvoiceData } from './DebitNoteInvoiceSheet'

function num(v: string): number {
  const n = Number.parseFloat(v)
  return Number.isFinite(n) ? n : 0
}

/**
 * Downloads a saved Debit Note Invoice as an .xlsx file, laid out to
 * mirror the printed form: letterhead + doc-control header, Supplier /
 * Invoice details, the line-items table with a computed Total column,
 * and the Sub Total / CGST / SGST / IGST / TOTAL summary alongside
 * Debit Remarks, Rupees in words, Supplier Document Details and the
 * Prepared by / Authorized Signatory footer.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportDebitNoteInvoiceToExcel(data: DebitNoteInvoiceData) {
  const { utils, writeFile } = await import('xlsx')

  const aoa: (string | number)[][] = [
    ['VITHRAM INDIA', '', '', 'DOC NO :', data.doc_no],
    ['338/3 Venkateshwara Industrial Estate PKD Nagar', '', '', 'REV NO :', data.rev_no],
    ['PEELAMEDU, COIMBATORE-641004', '', '', 'REV DATE :', data.rev_date],
    [`DEBIT NOTE INVOICE${data.title ? ` - ${data.title.toUpperCase()}` : ''}`, '', '', '', ''],
    ['Supplier Name :', data.supplier_name, '', 'Inv. NO :', data.inv_no],
    ['Supplier Address :', data.supplier_address, '', 'Inv. Date :', data.inv_date],
    ['Supplier GST IN no. :', data.supplier_gstin, '', '', ''],
    ['Conduct Person :', data.conduct_person, '', 'Phone no :', data.phone_no],
    ['', '', '', '', ''],
    ['Sl.no', 'Product Description', 'Drawing No', 'Material', 'HSN Code', 'Qty', 'UOM', 'Debit Value/Unit', 'Total'],
  ]

  let subTotal = 0
  data.rows.forEach((row, i) => {
    const total = num(row.qty) * num(row.debit_value)
    subTotal += total
    aoa.push([
      i + 1,
      row.product_description,
      row.drawing_no,
      row.material,
      row.hsn_code,
      num(row.qty),
      row.uom,
      num(row.debit_value),
      total,
    ])
  })

  const cgstAmount = subTotal * (num(data.cgst_rate) / 100)
  const sgstAmount = subTotal * (num(data.sgst_rate) / 100)
  const igstAmount = subTotal * (num(data.igst_rate) / 100)
  const grandTotal = subTotal + cgstAmount + sgstAmount + igstAmount

  aoa.push(['', '', '', '', '', '', '', '', ''])
  aoa.push(['Debit Remarks :', data.debit_remarks, '', '', '', '', '', 'Sub Total', subTotal])
  aoa.push(['Rupees in words :', data.rupees_in_words, '', '', '', '', '', `CGST (${data.cgst_rate || 0}%)`, cgstAmount])
  aoa.push(['Supplier Document Details :', data.supplier_document_details, '', '', '', '', '', `SGST (${data.sgst_rate || 0}%)`, sgstAmount])
  aoa.push(['', '', '', '', '', '', '', `IGST (${data.igst_rate || 0}%)`, igstAmount])
  aoa.push(['', '', '', '', '', '', '', 'TOTAL', grandTotal])
  aoa.push(['', '', '', '', '', '', '', '', ''])
  aoa.push([
    'We declare that this invoice shows the actual price of goods described and that all particulars are true and correct.',
  ])
  aoa.push(['', '', '', '', '', '', '', '', ''])
  aoa.push(['Prepared by', data.prepared_by, '', '', '', '', '', 'For VITHRAM INDIA', 'Authorized Signatory'])

  const sheet = utils.aoa_to_sheet(aoa)
  sheet['!cols'] = [
    { wch: 22 },
    { wch: 26 },
    { wch: 14 },
    { wch: 12 },
    { wch: 10 },
    { wch: 8 },
    { wch: 8 },
    { wch: 16 },
    { wch: 14 },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Debit Note Invoice')

  const safeTitle = (data.title || data.inv_no || 'debit-note-invoice').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `Debit-Note-Invoice-${safeTitle || 'report'}.xlsx`)
}
