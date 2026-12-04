import { type ClearanceAssemblyData } from './ClearanceAssemblyReportSheet'

/**
 * Downloads a saved "Clearance Recorded During Assembly" report as an
 * .xlsx file, laid out to mirror the printed form: doc-control header,
 * the title banner, the Pump Model/Date/Pump Sr No/Our SO No/Cust PO No
 * grid, the Rotor & Rotorcase Clearance table, the Mesh/Front/Back
 * Clearance sections, Shim Thickness, Height Block, and the
 * Remarks/Assembled By/Inspected By footer.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportClearanceAssemblyReportToExcel(data: ClearanceAssemblyData) {
  const { utils, writeFile } = await import('xlsx')

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', '', '', 'DOC NO :', data.doc_no],
    ['', '', '', '', 'REV NO :', data.rev_no],
    ['', '', '', '', 'REV DATE :', data.rev_date],
    [`CLEARANCE RECORDED DURING ASSEMBLY${data.title ? ` - ${data.title.toUpperCase()}` : ''}`, '', '', '', '', ''],
    ['Pump Model:', data.pump_model, 'Date:', data.date, '', ''],
    ['Pump Sr No:', data.pump_sr_no, 'Our So No:', data.our_so_no, '', ''],
    ['Cust Po No:', data.cust_po_no, '', '', '', ''],
    ['ROTOR & ROTORCASE CLEARANCE', '', 'Reading 1', 'Reading 2', '', ''],
    ['Side Clearance Top Left Motor', '', data.side_clearance_top_left_motor_1, data.side_clearance_top_left_motor_2],
    ['Side Clearance Top Right Motor', '', data.side_clearance_top_right_motor_1, data.side_clearance_top_right_motor_2],
    ['Side Clearance Bottom Left Motor', '', data.side_clearance_bottom_left_motor_1, data.side_clearance_bottom_left_motor_2],
    ['Side Clearance Bottom Right Motor', '', data.side_clearance_bottom_right_motor_1, data.side_clearance_bottom_right_motor_2],
    ['Top Rotor (A) - Center Side', '', data.top_rotor_a_center_side_1, data.top_rotor_a_center_side_2],
    ['Bottom Rotor (B) - Center Side', '', data.bottom_rotor_b_center_side_1, data.bottom_rotor_b_center_side_2],
    ['MESH CLEARANCE', '', '', '', '', ''],
    ['1st', data.mesh_clearance_1st],
    ['2nd', data.mesh_clearance_2nd],
    ['3rd', data.mesh_clearance_3rd],
    ['FRONT CLEARANCE', '', '', '', '', ''],
    ['Top Rotor (A)', data.front_clearance_top_rotor_a],
    ['Bottom Rotor (B)', data.front_clearance_bottom_rotor_b],
    ['BACK CLEARANCE', '', '', '', '', ''],
    ['Top Rotor (A)', data.back_clearance_top_rotor_a],
    ['Bottom Rotor (B)', data.back_clearance_bottom_rotor_b],
    ['SHIM THICKNESS IN MM', '', '', '', '', ''],
    ['Top Side', data.shim_thickness_top_side],
    ['Bottom Side', data.shim_thickness_bottom_side],
    ['HEIGHT BLOCK LENGTH IN MM', '', '', '', '', ''],
    ['Motor Side', data.height_block_length_motor_side],
    ['Pump Side', data.height_block_length_pump_side],
    ['HEIGHT BLOCK SHIM THICKNESS IN MM', '', '', '', '', ''],
    ['Motor Side', data.height_block_shim_thickness_motor_side],
    ['Pump Side', data.height_block_shim_thickness_pump_side],
    ['Remarks:', data.remarks],
    ['Assembled By:', data.assembled_by, 'Inspected By:', data.inspected_by],
  ]

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [
    { wch: 32 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 12 },
    { wch: 12 },
  ]

  sheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 3 } },
    { s: { r: 3, c: 0 }, e: { r: 3, c: 5 } },
    { s: { r: 7, c: 0 }, e: { r: 7, c: 1 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Clearance Assembly Report')

  const safeTitle = (data.title || 'clearance-assembly-report').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `Clearance-Assembly-Report-${safeTitle || 'report'}.xlsx`)
}
