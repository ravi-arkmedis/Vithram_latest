import { formatMaterialIssueRegisterDMY, type MaterialIssueRegisterData } from './MaterialIssueRegisterSheet'

/**
 * Downloads a saved Material Requisition cum Issue Register as an .xlsx
 * file, laid out to mirror the printed form: doc-control header, the
 * title banner, and the flat table of Date, Requested By, Department,
 * Purpose, Raw Material Description, Required Quantity, Issued
 * Quantity, Issued By, Received By.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportMaterialIssueRegisterToExcel(data: MaterialIssueRegisterData) {
  const { utils, writeFile } = await import('xlsx')

  // Rows 0-2: doc-control block. Row 3: banner. Row 4: column headers.
  // Data rows begin at row 5.
  const BANNER_ROW = 3

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', '', '', '', '', 'DOC NO :', data.doc_no],
    ['', '', '', '', '', '', 'REV NO :', data.rev_no],
    ['', '', '', '', '', '', 'REV DATE :', data.rev_date],
    [
      `MATERIAL REQUISITION CUM ISSUE REGISTER${data.title ? ` - ${data.title.toUpperCase()}` : ''}`,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
    ],
    [
      'Date',
      'Requested By',
      'Department',
      'Purpose',
      'Raw Material Description',
      'Required Quantity',
      'Issued Quantity',
      'Issued By',
      'Received By',
    ],
  ]

  data.rows.forEach((row) => {
    aoa.push([
      formatMaterialIssueRegisterDMY(row.date),
      row.requested_by,
      row.department,
      row.purpose,
      row.raw_material_description,
      row.required_quantity,
      row.issued_quantity,
      row.issued_by,
      row.received_by,
    ])
  })

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [
    { wch: 12 },
    { wch: 16 },
    { wch: 14 },
    { wch: 16 },
    { wch: 30 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
  ]

  sheet['!merges'] = [
    // Logo cell + company title in the header block
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 5 } },
    // Full-width banner
    { s: { r: BANNER_ROW, c: 0 }, e: { r: BANNER_ROW, c: 8 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Material Issue Register')

  const safeTitle = (data.title || 'material-issue-register').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `Material-Issue-Register-${safeTitle || 'report'}.xlsx`)
}
