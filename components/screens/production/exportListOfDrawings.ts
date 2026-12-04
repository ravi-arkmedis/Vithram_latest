import type { ListOfDrawingsData } from './ListOfDrawingsSheet'

/**
 * Downloads a saved List of Drawings sheet as an .xlsx file, laid out to
 * mirror the printed form: doc-control header, the "LIST OF DRAWINGS"
 * banner, the drawings table, and the Prepared by / Approved by footer.
 * Grouped S.No values (same behaviour as the on-screen merged cells) are
 * only written once per group so the export reads the same way the
 * paper form does.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportListOfDrawingsToExcel(data: ListOfDrawingsData) {
  const { utils, writeFile } = await import('xlsx')

  const BANNER_ROW = 3

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', '', 'DOC NO :', data.doc_no],
    ['', '', '', 'REV NO :', data.rev_no],
    ['', '', '', 'REV DATE :', data.rev_date],
    [`LIST OF DRAWINGS${data.title ? ` - ${data.title.toUpperCase()}` : ''}`, '', '', '', ''],
    ['S.No', 'Part Name', 'Part number', 'Drawing number', 'Rev.No', 'Rev.Date', 'Remarks'],
  ]

  const dataStart = aoa.length
  let lastSNo = ''
  const sNoMerges: { s: { r: number; c: number }; e: { r: number; c: number } }[] = []
  let groupStartRow = -1

  data.rows.forEach((row, i) => {
    const excelRow = dataStart + i
    const sNo = row.s_no.trim()
    if (sNo !== '' && sNo === lastSNo) {
      // Same group as previous row — leave the S.No cell blank so the merge covers it.
      aoa.push(['', row.part_name, row.part_number, row.drawing_number, row.rev_no, row.rev_date, row.remarks])
    } else {
      if (groupStartRow >= 0 && excelRow - 1 > groupStartRow) {
        sNoMerges.push({ s: { r: groupStartRow, c: 0 }, e: { r: excelRow - 1, c: 0 } })
      }
      groupStartRow = excelRow
      aoa.push([sNo || i + 1, row.part_name, row.part_number, row.drawing_number, row.rev_no, row.rev_date, row.remarks])
    }
    lastSNo = sNo
  })
  if (groupStartRow >= 0 && dataStart + data.rows.length - 1 > groupStartRow) {
    sNoMerges.push({ s: { r: groupStartRow, c: 0 }, e: { r: dataStart + data.rows.length - 1, c: 0 } })
  }

  const footerStart = aoa.length
  aoa.push(['Prepared by', '', '', 'Approved by', '', '', ''])
  aoa.push([data.prepared_by, '', '', data.approved_by, '', '', ''])

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [
    { wch: 8 },
    { wch: 24 },
    { wch: 16 },
    { wch: 18 },
    { wch: 8 },
    { wch: 12 },
    { wch: 22 },
  ]

  sheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 2 } },
    { s: { r: BANNER_ROW, c: 0 }, e: { r: BANNER_ROW, c: 6 } },
    ...sNoMerges,
    { s: { r: footerStart, c: 0 }, e: { r: footerStart, c: 2 } },
    { s: { r: footerStart, c: 3 }, e: { r: footerStart, c: 6 } },
    { s: { r: footerStart + 1, c: 0 }, e: { r: footerStart + 1, c: 2 } },
    { s: { r: footerStart + 1, c: 3 }, e: { r: footerStart + 1, c: 6 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'List of Drawings')

  const safeTitle = (data.title || 'list-of-drawings').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `List-of-Drawings-${safeTitle || 'report'}.xlsx`)
}
