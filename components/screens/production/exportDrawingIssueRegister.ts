import { formatDrawingIssueRegisterDMY, type DrawingIssueRegisterData } from './DrawingIssueRegisterSheet'

/**
 * Downloads a saved Drawing Issue Register as an .xlsx file, laid out to
 * mirror the printed form: doc-control header, the "DRAWING ISSUE
 * REGISTER" banner, and the flat register table.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportDrawingIssueRegisterToExcel(data: DrawingIssueRegisterData) {
  const { utils, writeFile } = await import('xlsx')

  // Rows 0-2: doc-control block. Row 3: banner. Row 4: column headers.
  // Data rows begin at row 5.
  const BANNER_ROW = 3

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', '', 'DOC NO :', data.doc_no],
    ['', '', '', 'REV NO :', data.rev_no],
    ['', '', '', 'REV DATE :', data.rev_date],
    [`DRAWING ISSUE REGISTER${data.title ? ` - ${data.title.toUpperCase()}` : ''}`, '', '', '', ''],
    ['S.NO', 'PART NAME', 'DRAWING NO', 'REV DATE', 'ISSUED BY', 'ISSUED DATE', 'Remarks'],
  ]

  data.rows.forEach((row, i) => {
    aoa.push([
      i + 1,
      row.part_name,
      row.drawing_no,
      formatDrawingIssueRegisterDMY(row.rev_date),
      row.issued_by,
      formatDrawingIssueRegisterDMY(row.issued_date),
      row.remarks,
    ])
  })

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [
    { wch: 8 },
    { wch: 22 },
    { wch: 16 },
    { wch: 12 },
    { wch: 16 },
    { wch: 14 },
    { wch: 20 },
  ]

  sheet['!merges'] = [
    // Logo cell + company title in the header block
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 2 } },
    // Full-width banner
    { s: { r: BANNER_ROW, c: 0 }, e: { r: BANNER_ROW, c: 6 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Drawing Issue Register')

  const safeTitle = (data.title || 'drawing-issue-register').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `Drawing-Issue-Register-${safeTitle || 'report'}.xlsx`)
}
