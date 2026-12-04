import type { BomHgFileData } from './BomHgFileSheet'

/**
 * Downloads a saved BOM HG File ("Part List For <item>") as an .xlsx file,
 * laid out to mirror the printed form: doc-control header, the banner, and
 * the flat parts table with section-banner rows preserved as merged rows.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportBomHgFileToExcel(data: BomHgFileData) {
  const { utils, writeFile } = await import('xlsx')

  const BANNER_ROW = 2

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', '', 'DOC NO :', data.doc_no, 'Date :', data.report_date],
    ['', '', '', 'REV NO :', data.rev_no, 'REV DATE :', data.rev_date],
    [`Part List For ${data.item_name || ''}`, '', '', '', '', '', ''],
    ['Pos. No.', 'Part Name', 'Drawing No.', 'Drawing Reviewed Date', 'Dimension', 'Material', 'Qty', 'UOM'],
  ]

  const merges: { s: { r: number; c: number }; e: { r: number; c: number } }[] = [
    { s: { r: 0, c: 0 }, e: { r: 1, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 1, c: 2 } },
    { s: { r: BANNER_ROW, c: 0 }, e: { r: BANNER_ROW, c: 7 } },
  ]

  data.rows.forEach((row, i) => {
    const rowIndex = aoa.length
    if (row.kind === 'section') {
      aoa.push([row.label, '', '', '', '', '', '', ''])
      merges.push({ s: { r: rowIndex, c: 0 }, e: { r: rowIndex, c: 7 } })
    } else {
      aoa.push([
        row.pos_no,
        row.part_name,
        row.drawing_no,
        row.drawing_reviewed_date,
        row.dimension,
        row.material,
        row.qty,
        row.uom,
      ])
    }
  })

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [
    { wch: 9 },
    { wch: 30 },
    { wch: 16 },
    { wch: 18 },
    { wch: 20 },
    { wch: 12 },
    { wch: 7 },
    { wch: 7 },
  ]

  sheet['!merges'] = merges

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'BOM HG File')

  const safeTitle = (data.item_name || 'bom-hg-file').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `BOM-HG-File-${safeTitle || 'report'}.xlsx`)
}
