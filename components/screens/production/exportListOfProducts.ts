import type { ListOfProductsData } from './ListOfProductsSheet'

/**
 * Downloads a saved List of Products form as an .xlsx file, laid out to
 * mirror the printed form: doc-control header, the "LIST OF PRODUCTS"
 * banner, the flat product table (S.No., Description, Products, Raw
 * Material Used, Remarks), and the Prepared By / Approved By footer.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportListOfProductsToExcel(data: ListOfProductsData) {
  const { utils, writeFile } = await import('xlsx')

  // Rows 0-2: doc-control block. Row 3: banner. Row 4: column headers.
  // Data rows begin at row 5.
  const BANNER_ROW = 3

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', '', 'DOC NO :', data.doc_no],
    ['', '', '', 'REV NO :', data.rev_no],
    ['', '', '', 'REV DATE :', data.rev_date],
    [`LIST OF PRODUCTS${data.title ? ` - ${data.title.toUpperCase()}` : ''}`, '', '', '', ''],
    ['S.No.', 'Description', 'Products', 'Raw Material Used', 'Remarks'],
  ]

  data.rows.forEach((row, i) => {
    aoa.push([i + 1, row.description, row.products, row.raw_material_used, row.remarks])
  })

  const footerRow = aoa.length
  aoa.push(['Prepared By', data.prepared_by, '', 'Approved By', data.approved_by])

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [{ wch: 8 }, { wch: 32 }, { wch: 16 }, { wch: 22 }, { wch: 22 }]

  sheet['!merges'] = [
    // Logo cell + company title in the header block
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 2 } },
    // Full-width banner
    { s: { r: BANNER_ROW, c: 0 }, e: { r: BANNER_ROW, c: 4 } },
    // Footer row
    { s: { r: footerRow, c: 1 }, e: { r: footerRow, c: 2 } },
    { s: { r: footerRow, c: 4 }, e: { r: footerRow, c: 4 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'List of Products')

  const safeTitle = (data.title || 'list-of-products').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `List-of-Products-${safeTitle || 'report'}.xlsx`)
}
