import { formatServiceCallDMY, type ServiceCallRegisterData } from './ServiceCallRegisterSheet'

/**
 * Downloads a saved Service Call Register as an .xlsx file, laid out to
 * mirror the printed form: doc-control header, the "SERVICE CALL
 * REGISTER" banner, the two-row grouped header (Call details / Product
 * Received Details / If Post Warranty / If Under Warranty / Supplied
 * Details) and the flat data table with a leading S.No column.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportServiceCallRegisterToExcel(data: ServiceCallRegisterData) {
  const { utils, writeFile } = await import('xlsx')

  const GROUP_ROW = 3
  const HEADER_ROW = 4
  const TOTAL_COLS = 20 // S.No + 19 leaf columns

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', ...Array(12).fill(''), 'DOC NO :', data.doc_no],
    [...Array(14).fill(''), 'REV NO :', data.rev_no],
    [...Array(14).fill(''), 'REV DATE :', data.rev_date],
    [`SERVICE CALL REGISTER${data.title ? ` - ${data.title.toUpperCase()}` : ''}`, ...Array(TOTAL_COLS - 1).fill('')],
    [
      'S.No',
      'Call details', '', '', '', '',
      'Product Received Details', '', '', '',
      'If Post Warranty', '', '', '',
      'If Under Warranty', '', '',
      'Supplied Details', '', '', '',
    ],
    [
      '',
      'Date', 'Customer Name', 'Item Name', 'Specification', 'Nature of Problems',
      'Dc No', 'Date', 'Qty', 'Under warranty / post warranty',
      'Service Person Name', 'Service Report Ref.', 'Inv.No', 'Date',
      'Service Centre Name', 'Our DC.No', 'Date',
      'Service Ref.no', 'Recevd date:', 'Our Inv.No', 'Date',
    ],
  ]

  data.rows.forEach((row, i) => {
    aoa.push([
      i + 1,
      formatServiceCallDMY(row.date),
      row.customer_name,
      row.item_name,
      row.specification,
      row.nature_of_problems,
      row.dc_no,
      formatServiceCallDMY(row.product_received_date),
      row.qty,
      row.warranty_status,
      row.service_person_name,
      row.service_report_ref,
      row.post_warranty_inv_no,
      formatServiceCallDMY(row.post_warranty_date),
      row.service_centre_name,
      row.our_dc_no,
      formatServiceCallDMY(row.under_warranty_date),
      row.service_ref_no,
      formatServiceCallDMY(row.received_date),
      row.our_inv_no,
      formatServiceCallDMY(row.supplied_date),
    ])
  })

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [
    { wch: 5 },
    { wch: 11 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 18 },
    { wch: 10 }, { wch: 11 }, { wch: 6 }, { wch: 16 },
    { wch: 16 }, { wch: 14 }, { wch: 8 }, { wch: 11 },
    { wch: 16 }, { wch: 10 }, { wch: 11 },
    { wch: 12 }, { wch: 12 }, { wch: 10 },
  ]

  sheet['!merges'] = [
    // Logo cell + company title in the header block
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 13 } },
    // Full-width banner
    { s: { r: GROUP_ROW - 1, c: 0 }, e: { r: GROUP_ROW - 1, c: TOTAL_COLS - 1 } },
    // Grouped header row 1
    { s: { r: GROUP_ROW, c: 0 }, e: { r: HEADER_ROW, c: 0 } }, // S.No spans both header rows
    { s: { r: GROUP_ROW, c: 1 }, e: { r: GROUP_ROW, c: 5 } }, // Call details
    { s: { r: GROUP_ROW, c: 6 }, e: { r: GROUP_ROW, c: 9 } }, // Product Received Details
    { s: { r: GROUP_ROW, c: 10 }, e: { r: GROUP_ROW, c: 13 } }, // If Post Warranty
    { s: { r: GROUP_ROW, c: 14 }, e: { r: GROUP_ROW, c: 16 } }, // If Under Warranty
    { s: { r: GROUP_ROW, c: 17 }, e: { r: GROUP_ROW, c: 19 } }, // Supplied Details
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Service Call Register')

  const safeTitle = (data.title || 'service-call-register').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `Service-Call-Register-${safeTitle || 'report'}.xlsx`)
}
