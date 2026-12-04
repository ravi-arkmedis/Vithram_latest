import type { DesignDevelopmentVerificationData } from './DesignDevelopmentVerificationSheet'

/**
 * Downloads a saved Design & Development Verification sheet as an
 * .xlsx file, laid out to mirror the printed form: doc-control header,
 * the banner, the Customer/Product detail rows, the verification
 * table, and the "by:" / "Verification approved by:" footer.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportDesignDevelopmentVerificationToExcel(
  data: DesignDevelopmentVerificationData,
) {
  const { utils, writeFile } = await import('xlsx')

  const BANNER_ROW = 3

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', 'DOC NO :', data.doc_no],
    ['', '', 'REV NO :', data.rev_no],
    ['', '', 'REV DATE :', data.rev_date],
    [`DESIGN & DEVELOPMENT VERIFICATION${data.title ? ` - ${data.title.toUpperCase()}` : ''}`, '', '', ''],
    ['Customer Name', data.customer_name, '', ''],
    ['Product Name:', data.product_name, '', ''],
    ['Product Desprciption', data.product_description, '', ''],
    ['S. No.', 'Design Input Requirements', 'Design Output Requirements', 'Verification Results', 'Action Plan'],
  ]

  data.rows.forEach((row, i) => {
    aoa.push([
      i + 1,
      row.design_input_requirements,
      row.design_output_requirements,
      row.verification_results,
      row.action_plan,
    ])
  })

  const footerStart = aoa.length
  aoa.push(['by:', data.verified_by, '', '', ''])
  aoa.push(['Verification approved by:', data.approved_by, '', '', ''])

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [{ wch: 8 }, { wch: 30 }, { wch: 30 }, { wch: 30 }, { wch: 28 }]

  sheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 1 } },
    { s: { r: BANNER_ROW, c: 0 }, e: { r: BANNER_ROW, c: 4 } },
    { s: { r: 4, c: 1 }, e: { r: 4, c: 4 } },
    { s: { r: 5, c: 1 }, e: { r: 5, c: 4 } },
    { s: { r: 6, c: 1 }, e: { r: 6, c: 4 } },
    { s: { r: footerStart, c: 1 }, e: { r: footerStart, c: 4 } },
    { s: { r: footerStart + 1, c: 1 }, e: { r: footerStart + 1, c: 4 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Design Verification')

  const safeTitle = (data.title || data.product_name || 'design-development-verification')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
  writeFile(book, `Design-Development-Verification-${safeTitle || 'report'}.xlsx`)
}
