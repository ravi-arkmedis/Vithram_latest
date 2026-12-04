import { calcFeedbackTotal, type ServiceReportData } from './ServiceReportSheet'

/**
 * Downloads a saved Service Report as an .xlsx file, laid out to mirror
 * the printed form: doc-control header, the "SERVICE REPORT" banner,
 * customer/warranty details, nature-of-call as Yes/No text (checkboxes
 * don't survive to a spreadsheet cell), the three narrative sections, the
 * customer feedback rating table, and the footer signatures.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportServiceReportToExcel(data: ServiceReportData) {
  const { utils, writeFile } = await import('xlsx')

  const checkMark = (v: boolean) => (v ? 'YES' : 'NO')
  const total = Number(data.feedback_total) || calcFeedbackTotal(data.feedback_ratings)

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', '', '', 'DOC NO :', data.doc_no],
    ['', '', '', '', 'REV NO :', data.rev_no],
    ['', '', '', '', 'REV DATE :', data.rev_date],
    ['SERVICE REPORT', '', '', '', '', ''],
    ['CUSTOMER NAME & ADDRESS', '', 'REPORT NO :', data.report_no, '', ''],
    [data.customer_name_address, '', 'DATE :', data.report_date, '', ''],
    ['', '', 'PRODUCT', data.product, '', ''],
    ['', '', 'WARRANTY: Under warranty', checkMark(data.warranty_under), 'Post warranty', checkMark(data.warranty_post)],
    ['NATURE OF CALL', '', '', '', '', ''],
    ['Complaint', checkMark(data.nature_complaint), '', 'Call Date :', data.call_date, ''],
    ['Service / Installation', checkMark(data.nature_service_install), '', 'Time :', data.call_time, ''],
    ['AMC', checkMark(data.nature_amc), '', 'Called By :', data.called_by, ''],
    ['Post warranty service', checkMark(data.nature_post_warranty), '', '', '', ''],
    ['Problem / Condition of the system Before servicing', '', '', '', '', ''],
    [data.problem_before, '', '', '', '', ''],
    ['Action taken & parts replaced', '', '', '', '', ''],
    [data.action_taken, '', '', '', '', ''],
    ['Condition of the system after Servicing', '', '', '', '', ''],
    [data.condition_after, '', '', '', '', ''],
    ['Date :', data.closing_date, '', 'Time :', data.closing_time, ''],
    ['Customer Feedback', '', '', '', '', ''],
    ['Question', '', '', '1', '2', '3/4/5'],
  ]

  data.feedback_ratings.forEach((r, i) => {
    aoa.push([`${i + 1}. ${r.question}`, '', '', '', '', `Rating: ${r.rating || '-'}`])
  })

  aoa.push(['Total :', '', '', '', '', `${total} /25`])
  aoa.push(['Service Engineer', '', data.service_engineer_name, 'Customer Sign :', '', ''])
  aoa.push(['', '', '', 'Customer Name :', data.customer_sign_name, ''])
  aoa.push(['', '', '', 'Designation :', data.designation, ''])

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [
    { wch: 24 },
    { wch: 10 },
    { wch: 18 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
  ]

  sheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 2, c: 1 } },
    { s: { r: 3, c: 0 }, e: { r: 3, c: 5 } },
    { s: { r: 4, c: 0 }, e: { r: 4, c: 1 } },
    { s: { r: 5, c: 0 }, e: { r: 6, c: 1 } },
    { s: { r: 8, c: 0 }, e: { r: 8, c: 5 } },
    { s: { r: 13, c: 0 }, e: { r: 13, c: 5 } },
    { s: { r: 14, c: 0 }, e: { r: 14, c: 5 } },
    { s: { r: 15, c: 0 }, e: { r: 15, c: 5 } },
    { s: { r: 16, c: 0 }, e: { r: 16, c: 5 } },
    { s: { r: 17, c: 0 }, e: { r: 17, c: 5 } },
    { s: { r: 18, c: 0 }, e: { r: 18, c: 5 } },
    { s: { r: 20, c: 0 }, e: { r: 20, c: 5 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Service Report')

  const safeName = (data.report_no || data.customer_name_address || 'service-report')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
  writeFile(book, `Service-Report-${safeName || 'report'}.xlsx`)
}
