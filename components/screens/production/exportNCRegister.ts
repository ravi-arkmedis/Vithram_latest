import { formatNCRegisterDMY, type NCRegisterData } from './NCRegisterSheet'

/**
 * Downloads a saved Internal & Supplier NC Register as an .xlsx file,
 * laid out to mirror the printed form: doc-control header, the title
 * banner, the grouped "Disposition" header (Rework / Reject / CA), and
 * the flat data table.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportNCRegisterToExcel(data: NCRegisterData) {
  const { utils, writeFile } = await import('xlsx')

  // Rows 0-2: doc-control block. Row 3: banner. Rows 4-5: headers.
  const BANNER_ROW = 3

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', '', '', '', '', '', '', '', 'DOC NO :', data.doc_no],
    ['', '', '', '', '', '', '', '', '', 'REV NO :', data.rev_no],
    ['', '', '', '', '', '', '', '', '', 'REV DATE :', data.rev_date],
    [
      `INTERNAL & SUPPLIER NC REGISTER${data.title ? ` - ${data.title.toUpperCase()}` : ''}`,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
    ],
    [
      'NC.No',
      'Date',
      'GRN REF.No',
      'SUPPLIER Name / HOUSE',
      'ITEM RECEIVED FROM',
      'Part Name & Drawing No.',
      'Total Quantity',
      'NCQ',
      'Nature of Nonconformance',
      'Disposition',
      '',
      '',
      'RW Qty Status',
      'Ref. No',
      'Status',
    ],
    ['', '', '', '', '', '', '', '', '', 'Rework', 'Reject', 'CA', '', '', ''],
  ]

  data.rows.forEach((row) => {
    aoa.push([
      row.nc_no,
      formatNCRegisterDMY(row.date),
      row.grn_ref_no,
      row.supplier_name,
      row.item_received_from,
      row.part_name_drawing_no,
      row.total_quantity,
      row.ncq,
      row.nature_of_nonconformance,
      row.rework_qty,
      row.reject_qty,
      row.ca_qty,
      row.rw_qty_status,
      row.ref_no,
      row.status,
    ])
  })

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [
    { wch: 8 },
    { wch: 11 },
    { wch: 11 },
    { wch: 20 },
    { wch: 16 },
    { wch: 20 },
    { wch: 10 },
    { wch: 8 },
    { wch: 40 },
    { wch: 8 },
    { wch: 8 },
    { wch: 8 },
    { wch: 20 },
    { wch: 16 },
    { wch: 14 },
  ]

  sheet['!merges'] = [
    // Logo cell + company title in the header block
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 8 } },
    // Full-width banner
    { s: { r: BANNER_ROW, c: 0 }, e: { r: BANNER_ROW, c: 14 } },
    // Disposition group header
    { s: { r: 4, c: 9 }, e: { r: 4, c: 11 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'NC Register')

  const safeTitle = (data.title || 'nc-register').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `Internal-Supplier-NC-Register-${safeTitle || 'report'}.xlsx`)
}
