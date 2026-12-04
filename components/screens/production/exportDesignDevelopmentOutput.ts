import type { DesignDevelopmentOutputData } from './DesignDevelopmentOutputSheet'

/**
 * Downloads a saved Design & Development Output sheet as an .xlsx file,
 * laid out to mirror the printed form: doc-control header, the banner,
 * the Customer/Product detail rows, and the output details table.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportDesignDevelopmentOutputToExcel(data: DesignDevelopmentOutputData) {
  const { utils, writeFile } = await import('xlsx')

  const BANNER_ROW = 3

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', 'DOC NO :', data.doc_no],
    ['', '', 'REV NO :', data.rev_no],
    ['', '', 'REV DATE :', data.rev_date],
    [`DESIGN & DEVELOPMENT OUTPUT${data.title ? ` - ${data.title.toUpperCase()}` : ''}`, '', '', ''],
    ['Customer Name', data.customer_name, '', ''],
    ['Product Name:', data.product_name, '', ''],
    ['Product Desprciption', data.product_description, '', ''],
    ['S No', 'Details of output', 'Design document no.', 'Prepared & date', 'Verified & approved by & date'],
  ]

  data.rows.forEach((row, i) => {
    aoa.push([
      i + 1,
      row.details_of_output,
      row.design_document_no,
      row.prepared_by_date,
      row.verified_by_date,
    ])
  })

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [{ wch: 8 }, { wch: 36 }, { wch: 22 }, { wch: 22 }, { wch: 26 }]

  sheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 1 } },
    { s: { r: BANNER_ROW, c: 0 }, e: { r: BANNER_ROW, c: 4 } },
    { s: { r: 4, c: 1 }, e: { r: 4, c: 4 } },
    { s: { r: 5, c: 1 }, e: { r: 5, c: 4 } },
    { s: { r: 6, c: 1 }, e: { r: 6, c: 4 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Design Output')

  const safeTitle = (data.title || data.product_name || 'design-development-output')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
  writeFile(book, `Design-Development-Output-${safeTitle || 'report'}.xlsx`)
}
