import type { ProformaInvoiceData } from './ProformaInvoiceSheet'

function num(v: string): number {
  const n = Number.parseFloat(v)
  return Number.isFinite(n) ? n : 0
}

/**
 * Downloads a saved Proforma Invoice as an .xlsx file, laid out to
 * mirror the printed form: P.I No header, Customer / Ship To blocks,
 * the order/transport/payment grid, the line-items table with a
 * computed Amount column, and the Sub Total / Packing / Freight /
 * Basic Total / CGST / SGST / IGST / Round Off / Grand Total / Advance
 * / Balance Payment summary alongside bank details and Rupees in
 * words.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportProformaInvoiceToExcel(data: ProformaInvoiceData) {
  const { utils, writeFile } = await import('xlsx')

  const aoa: (string | number)[][] = [
    [`PROFORMA INVOICE${data.title ? ` - ${data.title.toUpperCase()}` : ''}`],
    ['P.I No :', data.pi_no],
    [],
    ['CUSTOMER', '', 'SHIP TO'],
    [data.customer_name, '', data.ship_to_name],
    [data.customer_address, '', data.ship_to_address],
    [data.customer_gstin, '', data.ship_to_gstin],
    [],
    ['Cust Po No', data.cust_po_no],
    ['Order Confn No.', data.order_confn_no],
    ['Mode of Transport', data.mode_of_transport],
    ['Payment Terms', data.payment_terms],
    [data.invoice_note],
    [],
    ['Sr No', 'Item Description', 'Item Code', 'Qty (Nos)', 'Unit Rate (Rs.)', 'Amount (Rs.)'],
  ]

  let subTotal = 0
  let totalQty = 0
  data.rows.forEach((row, i) => {
    const amount = num(row.qty) * num(row.unit_rate)
    subTotal += amount
    totalQty += num(row.qty)
    aoa.push([i + 1, row.item_description, row.item_code, num(row.qty), num(row.unit_rate), amount])
  })

  const basicTotal = subTotal + num(data.packing_charges) + num(data.freight_charges)
  const cgstAmount = basicTotal * (num(data.cgst_rate) / 100)
  const sgstAmount = basicTotal * (num(data.sgst_rate) / 100)
  const igstAmount = basicTotal * (num(data.igst_rate) / 100)
  const grandTotal = basicTotal + cgstAmount + sgstAmount + igstAmount + num(data.round_off)
  const balancePayment = grandTotal - num(data.advance_received)

  aoa.push([totalQty, '', '', '', 'Sub Total', subTotal])
  aoa.push(['', '', '', '', 'Packing Charges', num(data.packing_charges)])
  aoa.push(['', '', '', '', 'Freight Charges', num(data.freight_charges)])
  aoa.push(['', '', '', '', 'Basic Total', basicTotal])
  aoa.push(['', '', '', '', `CGST (${data.cgst_rate || 0}%)`, cgstAmount])
  aoa.push(['', '', '', '', `SGST (${data.sgst_rate || 0}%)`, sgstAmount])
  aoa.push(['', '', '', '', `IGST (${data.igst_rate || 0}%)`, igstAmount])
  aoa.push(['', '', '', '', 'Round Off', num(data.round_off)])
  aoa.push(['', '', '', '', 'Grand Total', grandTotal])
  aoa.push(['', '', '', '', 'Advance Payment Received', num(data.advance_received)])
  aoa.push(['', '', '', '', 'Balance Payment', balancePayment])
  aoa.push(['', '', '', '', 'TOTAL', balancePayment])
  aoa.push([])
  aoa.push(['Payment to be made to :'])
  aoa.push(['Account Name :', data.bank_account_name])
  aoa.push(['Vithram Account No :', data.bank_account_no])
  aoa.push(['IFSC :', data.bank_ifsc])
  aoa.push(['Bank :', data.bank_name])
  aoa.push(['Branch :', data.bank_branch])
  aoa.push([])
  aoa.push(['Rupees in words :', data.rupees_in_words])
  aoa.push(['Our GSTIN :', '33AALFV2868E1ZZ'])
  aoa.push([])
  aoa.push(['Prepared by', data.prepared_by, '', '', 'For VITHRAM INDIA', 'Authorised Signatory'])

  const sheet = utils.aoa_to_sheet(aoa)
  sheet['!cols'] = [
    { wch: 22 },
    { wch: 30 },
    { wch: 14 },
    { wch: 10 },
    { wch: 16 },
    { wch: 14 },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Proforma Invoice')

  const safeTitle = (data.title || data.pi_no || 'proforma-invoice').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `Proforma-Invoice-${safeTitle || 'report'}.xlsx`)
}
