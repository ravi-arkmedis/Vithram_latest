import { formatStockRegisterDMY, type StockRegisterData } from './StockRegisterSheet'

/**
 * Downloads a saved Stock Register as an .xlsx file, laid out to mirror
 * the printed form: doc-control header, the "STOCK REGISTER" banner, the
 * Item Desc / U.O.M. / MSL info row, the grouped RECEIPT/ISSUE table
 * (Date, Opening Balance, GRN No., Batch No., Quantity, Ref.#, Quantity,
 * Closing Balance, Sign., Remarks), and the Prepared By / Reviewed By /
 * Approved By footer.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportStockRegisterSheetToExcel(data: StockRegisterData) {
  const { utils, writeFile } = await import('xlsx')

  // Rows 0-2: doc-control block. Row 3: banner. Row 4: item info.
  // Row 5: group headers. Row 6: column headers. Data rows begin at row 7.
  const BANNER_ROW = 3
  const INFO_ROW = 4
  const GROUP_ROW = 5
  const HEADER_ROW = 6

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', '', '', '', '', '', 'DOC NO :', data.doc_no],
    ['', '', '', '', '', '', '', 'REV NO :', data.rev_no],
    ['', '', '', '', '', '', '', 'REV DATE :', data.rev_date],
    [`STOCK REGISTER${data.title ? ` - ${data.title.toUpperCase()}` : ''}`, '', '', '', '', '', '', '', '', ''],
    ['Item Desc.:', data.item_desc, '', '', '', 'U.O.M.', data.uom, 'MSL', data.msl, ''],
    ['', '', '', 'RECEIPT', '', 'ISSUE', '', '', '', ''],
    [
      'Date',
      'Opening Balance',
      'GRN No.',
      'Batch No.',
      'Quantity',
      'Ref.#',
      'Quantity',
      'Closing Balance',
      'Sign.',
      'Remarks',
    ],
  ]

  data.rows.forEach((row) => {
    aoa.push([
      formatStockRegisterDMY(row.date),
      row.opening_balance,
      row.grn_no,
      row.receipt_batch_no,
      row.receipt_quantity,
      row.issue_ref_no,
      row.issue_quantity,
      row.closing_balance,
      row.sign,
      row.remarks,
    ])
  })

  const footerRow = aoa.length
  aoa.push(['Prepared By', data.prepared_by, '', 'Reviewed By', data.reviewed_by, '', 'Approved By', data.approved_by, '', ''])

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [
    { wch: 12 },
    { wch: 14 },
    { wch: 12 },
    { wch: 12 },
    { wch: 10 },
    { wch: 12 },
    { wch: 10 },
    { wch: 14 },
    { wch: 10 },
    { wch: 16 },
  ]

  sheet['!merges'] = [
    // Logo cell + company title in the header block
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 6 } },
    // Full-width banner
    { s: { r: BANNER_ROW, c: 0 }, e: { r: BANNER_ROW, c: 9 } },
    // Item info row
    { s: { r: INFO_ROW, c: 1 }, e: { r: INFO_ROW, c: 4 } },
    { s: { r: INFO_ROW, c: 8 }, e: { r: INFO_ROW, c: 9 } },
    // Group headers
    { s: { r: GROUP_ROW, c: 3 }, e: { r: GROUP_ROW, c: 4 } },
    { s: { r: GROUP_ROW, c: 5 }, e: { r: GROUP_ROW, c: 6 } },
    // Footer row
    { s: { r: footerRow, c: 1 }, e: { r: footerRow, c: 2 } },
    { s: { r: footerRow, c: 4 }, e: { r: footerRow, c: 5 } },
    { s: { r: footerRow, c: 7 }, e: { r: footerRow, c: 9 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Stock Register')

  const safeTitle = (data.title || data.item_desc || 'stock-register').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `Stock-Register-${safeTitle || 'report'}.xlsx`)
}
