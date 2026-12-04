import type { PurchaseOrderFormData } from './PurchaseOrderFormSheet'

/** Parses a text field as a number for derived amounts; blank/invalid -> 0. */
function num(v: string): number {
  const n = Number.parseFloat(v)
  return Number.isFinite(n) ? n : 0
}

/**
 * Downloads a saved Purchase Order sheet as an .xlsx file, laid out to
 * mirror the printed form: doc-control header, the banner, PO No/Date/
 * Order Status/To/Supplier details, the line-items table, the Payment
 * Details/Deliver/Inspection block alongside the TNGST/CST/Surcharge/
 * Total Amount summary, and the Prepared by / Authorized Signatory
 * footer.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportPurchaseOrderFormToExcel(data: PurchaseOrderFormData) {
  const { utils, writeFile } = await import('xlsx')

  const subTotal = data.rows.reduce((sum, r) => sum + num(r.qty) * num(r.price_per_unit), 0)
  const tngstAmount = subTotal * (num(data.tngst_rate) / 100)
  const cstAmount = subTotal * (num(data.cst_rate) / 100)
  const surchargeAmount = subTotal * (num(data.surcharge_rate) / 100)
  const totalAmount = subTotal + tngstAmount + cstAmount + surchargeAmount

  const BANNER_ROW = 3

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', '', 'DOC NO :', data.doc_no],
    ['', '', '', 'REV NO :', data.rev_no],
    ['', '', '', 'REV DATE :', data.rev_date],
    [`PURCHASE ORDER${data.title ? ` - ${data.title.toUpperCase()}` : ''}`, '', '', '', ''],
    ['Purchase Order No.', data.po_no, '', 'Date', data.po_date],
    ['Order Status', data.order_status, '', '', ''],
    ['To', data.to_address, '', 'Supplier Code', data.supplier_code],
    ['', '', '', 'Supplier Ref.', data.supplier_ref],
    ['', '', '', 'Our Ref.', data.our_ref],
    [],
    ['S.No', 'Description', 'Specification', 'Unit', 'Qty', 'Price / Unit', 'Amount'],
  ]

  data.rows.forEach((row, i) => {
    const amount = num(row.qty) * num(row.price_per_unit)
    aoa.push([i + 1, row.description, row.specification, row.unit, row.qty, row.price_per_unit, amount])
  })

  aoa.push([])
  aoa.push(['Payment Details', data.payment_details, '', 'TNGST %', data.tngst_rate, '', tngstAmount])
  aoa.push(['Deliver', data.deliver, '', 'CST %', data.cst_rate, '', cstAmount])
  aoa.push(['', '', '', 'Surcharge %', data.surcharge_rate, '', surchargeAmount])
  aoa.push(['Inspection report', data.inspection_required, '', 'Total Amount', '', '', totalAmount])
  aoa.push([])
  aoa.push(['Prepared by', data.prepared_by, '', 'Authorized Signatory'])

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [
    { wch: 14 },
    { wch: 28 },
    { wch: 22 },
    { wch: 12 },
    { wch: 10 },
    { wch: 14 },
    { wch: 14 },
  ]

  sheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 1 } },
    { s: { r: BANNER_ROW, c: 0 }, e: { r: BANNER_ROW, c: 4 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Purchase Order')

  const safeTitle = (data.title || data.po_no || 'purchase-order').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `Purchase-Order-${safeTitle || 'report'}.xlsx`)
}
