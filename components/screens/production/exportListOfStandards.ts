import type { ListOfStandardsData } from './ListOfStandardsSheet'

/**
 * Downloads a saved List of Standards form as an .xlsx file, laid out to
 * mirror the printed form: doc-control header, the "LIST OF STANDARDS"
 * banner, and the flat standards table (Sr. No., Title of Standard, Code,
 * Version, Rev No, Rev date, Remarks).
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportListOfStandardsToExcel(data: ListOfStandardsData) {
  const { utils, writeFile } = await import('xlsx')

  const BANNER_ROW = 3

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', '', '', '', '', 'DOC NO :', data.doc_no],
    ['', '', '', '', '', '', 'REV NO :', data.rev_no],
    ['', '', '', '', '', '', 'REV DATE :', data.rev_date],
    [`LIST OF STANDARDS${data.title ? ` - ${data.title.toUpperCase()}` : ''}`, '', '', '', '', '', '', ''],
    ['Sr. No.', 'Title of Standard', 'Code', 'Version', 'Rev No', 'Rev date', 'Remarks', ''],
  ]

  data.rows.forEach((row, i) => {
    aoa.push([i + 1, row.title_of_standard, row.code, row.version, row.rev_no, row.rev_date, row.remarks, ''])
  })

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [{ wch: 8 }, { wch: 42 }, { wch: 22 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 16 }, { wch: 2 }]

  sheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 5 } },
    { s: { r: BANNER_ROW, c: 0 }, e: { r: BANNER_ROW, c: 7 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'List of Standards')

  const safeTitle = (data.title || 'list-of-standards').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `List-of-Standards-${safeTitle || 'report'}.xlsx`)
}
