import { formatRouteCardDMY, type RouteCardData } from './RouteCardSheet'

/**
 * Downloads a saved Route Card as an .xlsx file, laid out to mirror the
 * printed form: doc-control header, the "ROUTE CARD" banner, the OC /
 * Customer / Product detail fields, the process table with the grouped
 * "Process date" (Start date / End date) header, and the Signature /
 * Invoice footer.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportRouteCardSheetToExcel(data: RouteCardData) {
  const { utils, writeFile } = await import('xlsx')

  // Rows 0-2: doc-control block. Row 3: banner. Rows 4-8: OC/Customer/Product
  // detail fields. Rows 9-10: (grouped) process table column headers.
  // Data rows begin at row 11.
  const BANNER_ROW = 3

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', '', '', '', '', 'DOC NO :', data.doc_no],
    ['', '', '', '', '', '', 'REV NO :', data.rev_no],
    ['', '', '', '', '', '', 'REV DATE :', data.rev_date],
    [`ROUTE CARD${data.title ? ` - ${data.title.toUpperCase()}` : ''}`, '', '', '', '', '', '', '', '', '', ''],
    ['OC number', data.oc_number, '', '', '', 'OC  Date', formatRouteCardDMY(data.oc_date), '', '', '', ''],
    ['Customer Name', data.customer_name, '', '', '', 'Customer code', data.customer_code, '', '', '', ''],
    [
      'Product description', data.product_description, '', '', '', 'Product code', data.product_code, '', '', '', '',
    ],
    [
      'Expected delivery date',
      formatRouteCardDMY(data.expected_delivery_date),
      '', '', '',
      'Completed date',
      formatRouteCardDMY(data.completed_date),
      '', '', '', '',
    ],
    ['Team', data.team, '', '', '', 'Route card No', data.route_card_no, '', '', '', ''],
    ['S.no', 'Process Name', 'Process date', '', 'Process qty', 'Processed By (Name)', 'Machine Number', 'Accepted Qty', 'Rej Qty', 'Inspected by (Name)', 'Remarks'],
    ['', '', 'Start date', 'End date', '', '', '', '', '', '', ''],
  ]

  data.rows.forEach((row, i) => {
    aoa.push([
      i + 1,
      row.process_name,
      formatRouteCardDMY(row.start_date),
      formatRouteCardDMY(row.end_date),
      row.process_qty,
      row.processed_by,
      row.machine_number,
      row.accepted_qty,
      row.rej_qty,
      row.inspected_by,
      row.remarks,
    ])
  })

  const footerRow = aoa.length
  aoa.push(['Signature', data.signature, '', '', 'Invoice no', data.invoice_no, '', '', 'Inv date', formatRouteCardDMY(data.inv_date), ''])

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [
    { wch: 10 },
    { wch: 20 },
    { wch: 12 },
    { wch: 12 },
    { wch: 10 },
    { wch: 18 },
    { wch: 14 },
    { wch: 10 },
    { wch: 8 },
    { wch: 18 },
    { wch: 16 },
  ]

  sheet['!merges'] = [
    // Logo cell + company title in the header block
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 5 } },
    // Full-width banner
    { s: { r: BANNER_ROW, c: 0 }, e: { r: BANNER_ROW, c: 10 } },
    // OC/Customer/Product detail field rows (label|value|value|value|value | label|value|value|value|value|value)
    { s: { r: 4, c: 1 }, e: { r: 4, c: 4 } },
    { s: { r: 4, c: 6 }, e: { r: 4, c: 10 } },
    { s: { r: 5, c: 1 }, e: { r: 5, c: 4 } },
    { s: { r: 5, c: 6 }, e: { r: 5, c: 10 } },
    { s: { r: 6, c: 1 }, e: { r: 6, c: 4 } },
    { s: { r: 6, c: 6 }, e: { r: 6, c: 10 } },
    { s: { r: 7, c: 1 }, e: { r: 7, c: 4 } },
    { s: { r: 7, c: 6 }, e: { r: 7, c: 10 } },
    { s: { r: 8, c: 1 }, e: { r: 8, c: 4 } },
    { s: { r: 8, c: 6 }, e: { r: 8, c: 10 } },
    // Grouped "Process date" column header
    { s: { r: 9, c: 2 }, e: { r: 9, c: 3 } },
    // Rowspan-2 headers for the non-grouped process-table columns
    { s: { r: 9, c: 0 }, e: { r: 10, c: 0 } },
    { s: { r: 9, c: 1 }, e: { r: 10, c: 1 } },
    { s: { r: 9, c: 4 }, e: { r: 10, c: 4 } },
    { s: { r: 9, c: 5 }, e: { r: 10, c: 5 } },
    { s: { r: 9, c: 6 }, e: { r: 10, c: 6 } },
    { s: { r: 9, c: 7 }, e: { r: 10, c: 7 } },
    { s: { r: 9, c: 8 }, e: { r: 10, c: 8 } },
    { s: { r: 9, c: 9 }, e: { r: 10, c: 9 } },
    { s: { r: 9, c: 10 }, e: { r: 10, c: 10 } },
    // Footer row
    { s: { r: footerRow, c: 1 }, e: { r: footerRow, c: 3 } },
    { s: { r: footerRow, c: 5 }, e: { r: footerRow, c: 7 } },
    { s: { r: footerRow, c: 9 }, e: { r: footerRow, c: 10 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Route Card')

  const safeTitle = (data.title || data.route_card_no || 'route-card').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `Route-Card-${safeTitle || 'report'}.xlsx`)
}
