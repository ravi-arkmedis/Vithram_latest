import type { DesignDevelopmentInputsData } from './DesignDevelopmentInputsSheet'

/**
 * Downloads a saved Design & Development Inputs sheet as an .xlsx file,
 * laid out to mirror the printed form: doc-control header, the banner,
 * the Customer/Product detail rows, the requirements table, and the
 * Prepared by / Verified for adequacy & approved by footer.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportDesignDevelopmentInputsToExcel(data: DesignDevelopmentInputsData) {
  const { utils, writeFile } = await import('xlsx')

  const BANNER_ROW = 3

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', 'DOC NO :', data.doc_no],
    ['', '', 'REV NO :', data.rev_no],
    ['', '', 'REV DATE :', data.rev_date],
    [`DESIGN & DEVELOPMENT INPUTS${data.title ? ` - ${data.title.toUpperCase()}` : ''}`, '', '', ''],
    ['Customer Name:', data.customer_name, '', ''],
    ['Product Name:', data.product_name, '', ''],
    ['Product Description:', data.product_description, '', ''],
    ['S. No', 'Description', 'Input Data details', 'Remarks'],
  ]

  data.rows.forEach((row, i) => {
    aoa.push([i + 1, row.description, row.input_data_details, row.remarks])
  })

  const footerRow = aoa.length
  aoa.push(['Prepared by:', data.prepared_by, 'Verified for adequacy & approved by:', data.verified_by])

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [{ wch: 10 }, { wch: 40 }, { wch: 30 }, { wch: 22 }]

  sheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 1 } },
    { s: { r: BANNER_ROW, c: 0 }, e: { r: BANNER_ROW, c: 3 } },
    { s: { r: 4, c: 1 }, e: { r: 4, c: 3 } },
    { s: { r: 5, c: 1 }, e: { r: 5, c: 3 } },
    { s: { r: 6, c: 1 }, e: { r: 6, c: 3 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Design Inputs')

  const safeTitle = (data.title || data.product_name || 'design-development-inputs')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
  writeFile(book, `Design-Development-Inputs-${safeTitle || 'report'}.xlsx`)
}
