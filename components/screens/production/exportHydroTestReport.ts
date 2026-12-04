import { type HydroTestData } from './HydroTestReportSheet'

/**
 * Downloads a saved "Test Report - Hydro Test" as an .xlsx file, laid out
 * to mirror the printed form: doc-control header, the title banner, the
 * Pump Model/Type, Total/Inspected Qty and Spec/Time Duration grid, the
 * Testing Medium banner, the pressure schedule table, and the
 * Remarks/Special/Tested By footer.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportHydroTestReportToExcel(data: HydroTestData) {
  const { utils, writeFile } = await import('xlsx')

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', '', '', 'DOC NO :', data.doc_no],
    ['', '', '', '', 'REV NO :', data.rev_no],
    ['', '', '', '', 'REV DATE :', data.rev_date],
    [`TEST REPORT - HYDRO TEST${data.title ? ` - ${data.title.toUpperCase()}` : ''}`, '', '', '', '', ''],
    ['Pump Model:', data.pump_model, 'Pump Type:', data.pump_type, '', ''],
    ['Total Qty:', data.total_qty, 'Inspected Qty:', data.inspected_qty, '', ''],
    ['Spec', data.spec, 'Time Duration', data.time_duration_spec, '', ''],
    ['TESTING MEDIUM - WATER', '', '', '', '', ''],
    ['S.No', 'Pressure (Bar)', 'Time Duration', 'Remarks', '', ''],
  ]

  data.rows.forEach((row, i) => {
    aoa.push([i + 1, row.pressure_bar, row.time_duration, row.remarks, '', ''])
  })

  aoa.push(['Remarks:', data.remarks, '', '', '', ''])
  aoa.push(['Special:', data.special, '', '', '', ''])
  aoa.push(['Tested By:', data.tested_by, '', '', '', ''])

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [
    { wch: 16 },
    { wch: 20 },
    { wch: 16 },
    { wch: 24 },
    { wch: 12 },
    { wch: 12 },
  ]

  sheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 3 } },
    { s: { r: 3, c: 0 }, e: { r: 3, c: 5 } },
    { s: { r: 7, c: 0 }, e: { r: 7, c: 5 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Hydro Test Report')

  const safeTitle = (data.title || 'hydro-test-report').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `Hydro-Test-Report-${safeTitle || 'report'}.xlsx`)
}
