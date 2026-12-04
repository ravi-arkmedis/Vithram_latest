import { type TestReportProduct1Data } from './TestReportProduct1Sheet'

/**
 * Downloads a saved "Test Report - Product 1" as an .xlsx file, laid out
 * to mirror the printed form: doc-control header, the title banner, the
 * key/value spec grid, the performance-readings table, the Seal
 * Observation block with Noise Level, and the Checked By / Inspected By
 * signatures.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportTestReportProduct1ToExcel(data: TestReportProduct1Data) {
  const { utils, writeFile } = await import('xlsx')

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', '', '', '', '', '', 'DOC NO :', data.doc_no],
    ['', '', '', '', '', '', '', 'REV NO :', data.rev_no],
    ['', '', '', '', '', '', '', 'REV DATE :', data.rev_date],
    [
      `TEST REPORT - PRODUCT 1${data.title ? ` - ${data.title.toUpperCase()}` : ''}`,
      '', '', '', '', '', '', '', '',
    ],
    ['Test Report No:', data.test_report_no, '', 'Date:', data.report_date, '', '', '', ''],
    ['SD No:', data.sd_no, '', 'Front Clearance:', data.front_clearance, '', '', '', ''],
    ['Pump Model:', data.pump_model, '', 'Back Clearance:', data.back_clearance, '', '', '', ''],
    ['Pump Sr No:', data.pump_sr_no, '', 'Impeller Diameter:', data.impeller_diameter, '', '', '', ''],
    ['MOC:', data.moc, '', 'Housing:', data.housing, '', '', '', ''],
    ['O-Ring:', data.o_ring, '', 'Seal:', data.seal, '', '', '', ''],
    ['Motor Sr No:', data.motor_sr_no, '', 'Full Closed Pressure(Bar):', data.full_closed_pressure, '', '', '', ''],
    ['HP/RPM:', data.hp_rpm, '', 'Inlet Pipe Dia X Thread Size:', data.inlet_pipe_size, '', '', '', ''],
    ['Amps:', data.amps, '', 'Outlet Pipe Dia X Thread Size:', data.outlet_pipe_size, '', '', '', ''],
    ['S.No', 'Flow(M3/hr)', 'Pressure (Bar) (MWC)', 'Current (Amps)', 'R-Phase', 'Y-Phase', 'B-Phase', 'Power (Kw)', ''],
  ]

  data.rows.forEach((row, i) => {
    aoa.push([i + 1, row.flow, row.pressure, row.current, row.r_phase, row.y_phase, row.b_phase, row.power, ''])
  })

  const sealStartRow = aoa.length
  aoa.push(['Seal Observation', '', '', 'Noise Level:', data.noise_level, '', '', '', ''])
  aoa.push(['Installed', data.seal_installed, '', '', '', '', '', '', ''])
  aoa.push(['Initial Startup', data.seal_initial_startup, '', '', '', '', '', '', ''])
  aoa.push(['While Running', data.seal_while_running, '', '', '', '', '', '', ''])
  aoa.push(['Switch off', data.seal_switch_off, '', '', '', '', '', '', ''])
  aoa.push(['Start/Stop', data.seal_start_stop, '', '', '', '', '', '', ''])
  aoa.push(['Checked By:', data.checked_by, '', 'Inspected By:', data.inspected_by, '', '', '', ''])

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [
    { wch: 18 }, { wch: 14 }, { wch: 16 }, { wch: 16 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 8 },
  ]

  sheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 6 } },
    { s: { r: 3, c: 0 }, e: { r: 3, c: 8 } },
    { s: { r: sealStartRow, c: 0 }, e: { r: sealStartRow, c: 2 } },
    { s: { r: sealStartRow, c: 4 }, e: { r: sealStartRow, c: 8 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Test Report Product 1')

  const safeTitle = (data.title || 'test-report-product-1').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `Test-Report-Product-1-${safeTitle || 'report'}.xlsx`)
}
