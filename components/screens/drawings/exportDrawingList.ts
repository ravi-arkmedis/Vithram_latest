import { formatDMY, type DrawingListData } from './DrawingListSheet'

/**
 * Downloads a saved drawing list as an .xlsx file laid out to mirror the
 * printed form: doc-control block top-right, the "LIST OF DRAWINGS - <title>"
 * banner, the 7 columns, merged S.No cells per group, and the
 * Prepared By / Approved By footer.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client bundle
 * (it is only needed the moment a user clicks "Download Excel").
 */
export async function exportDrawingListToExcel(data: DrawingListData) {
  const { utils, writeFile } = await import('xlsx')

  // Rows 0-2 hold the doc-control block, row 3 the banner, row 4 the column
  // headers; data rows therefore begin at row 5.
  const BANNER_ROW = 3

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', '', '', '', 'DOC NO :', data.doc_no],
    ['', '', '', '', '', 'REV NO :', data.rev_no],
    ['', '', '', '', '', 'REV DATE :', data.rev_date],
    [`LIST OF DRAWINGS - ${data.title.toUpperCase()}`, '', '', '', '', '', ''],
    ['S.No', 'Part Name', 'Part number', 'Drawing number', 'Rev.No', 'Rev.Date', 'Remarks'],
  ]

  // Flat rows — S.No is simply the row's position, so it always increases
  // as rows are added (mirrors the printed sheet, one row per drawing).
  data.rows.forEach((row, ri) => {
    aoa.push([
      ri + 1,
      row.part_name,
      row.part_number,
      row.drawing_number,
      row.rev_no,
      formatDMY(row.rev_date),
      row.remarks,
    ])
  })

  // The "Approved By" value merge below spans columns 5-6, and a merged
  // region always displays its top-left cell — so the value must sit in
  // column 5 (not 6) or it gets hidden behind the blank cell on top of it.
  const footerRow = aoa.length
  aoa.push(['Prepared By', '', data.prepared_by, '', 'Approved By', data.approved_by, ''])

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [
    { wch: 6 },
    { wch: 38 },
    { wch: 14 },
    { wch: 18 },
    { wch: 8 },
    { wch: 14 },
    { wch: 16 },
  ]

  sheet['!merges'] = [
    // Logo cell + company title in the header block
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 4 } },
    // Full-width banner
    { s: { r: BANNER_ROW, c: 0 }, e: { r: BANNER_ROW, c: 6 } },
    // Footer: merge both the "Prepared By" / "Approved By" labels and their
    // value cells so the text is never clipped by a narrow column width.
    { s: { r: footerRow, c: 0 }, e: { r: footerRow, c: 1 } },
    { s: { r: footerRow, c: 2 }, e: { r: footerRow, c: 3 } },
    { s: { r: footerRow, c: 5 }, e: { r: footerRow, c: 6 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'List of Drawings')

  const safeTitle = (data.title || 'drawings').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `List-of-Drawings-${safeTitle || 'drawings'}.xlsx`)
}
