import type { DesignDevelopmentReviewData } from './DesignDevelopmentReviewSheet'

/**
 * Downloads a saved Design & Development Review sheet as an .xlsx file,
 * laid out to mirror the printed form: doc-control header, the banner,
 * the Customer/Product detail rows, the Date/Participants lines, the
 * review table, and the Prepared by / Verified & approved by footer.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportDesignDevelopmentReviewToExcel(data: DesignDevelopmentReviewData) {
  const { utils, writeFile } = await import('xlsx')

  const BANNER_ROW = 3

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', 'DOC NO :', data.doc_no],
    ['', '', 'REV NO :', data.rev_no],
    ['', '', 'REV DATE :', data.rev_date],
    [`DESIGN & DEVELOPMENT REVIEW${data.title ? ` - ${data.title.toUpperCase()}` : ''}`, '', '', ''],
    ['Customer Name:', data.customer_name, '', ''],
    ['Product Name:', data.product_name, '', ''],
    ['Product Desprciption', data.product_description, '', ''],
    ['1. Date:', data.review_date, '', ''],
    ['2. Participants of design review meeting:', data.participants, '', ''],
    ['S.No', 'Design stage', 'Details Reviewed', 'Outcome of review & changes suggested for incorporation in design'],
  ]

  data.rows.forEach((row, i) => {
    aoa.push([i + 1, row.design_stage, row.details_reviewed, row.outcome])
  })

  const footerStart = aoa.length
  aoa.push(['Prepared by & date:', data.prepared_by_date, '', ''])
  aoa.push(['Verified & approved by & date:', data.verified_by_date, '', ''])

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [{ wch: 10 }, { wch: 26 }, { wch: 36 }, { wch: 40 }]

  sheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 1 } },
    { s: { r: BANNER_ROW, c: 0 }, e: { r: BANNER_ROW, c: 3 } },
    { s: { r: 4, c: 1 }, e: { r: 4, c: 3 } },
    { s: { r: 5, c: 1 }, e: { r: 5, c: 3 } },
    { s: { r: 6, c: 1 }, e: { r: 6, c: 3 } },
    { s: { r: 7, c: 1 }, e: { r: 7, c: 3 } },
    { s: { r: 8, c: 1 }, e: { r: 8, c: 3 } },
    { s: { r: footerStart, c: 1 }, e: { r: footerStart, c: 3 } },
    { s: { r: footerStart + 1, c: 1 }, e: { r: footerStart + 1, c: 3 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Design Review')

  const safeTitle = (data.title || data.product_name || 'design-development-review')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
  writeFile(book, `Design-Development-Review-${safeTitle || 'report'}.xlsx`)
}
