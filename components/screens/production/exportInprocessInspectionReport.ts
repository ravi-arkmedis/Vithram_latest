import { type InprocessInspectionData, type InprocessInspectionRow } from './InprocessInspectionReportSheet'

const STATUS_LABEL: Record<InprocessInspectionData['status'], string> = {
  '': '',
  accepted: 'ACCEPTED',
  ca: 'CA',
  rejected: 'REJECTED',
}

function rowToAoa(row: InprocessInspectionRow, index: number): (string | number)[] {
  return [
    index + 1,
    row.description,
    row.drg_specification,
    row.inspection_method,
    row.first_off_1,
    row.first_off_2,
    row.obs_1,
    row.obs_2,
    row.obs_3,
    row.obs_4,
    row.obs_5,
    row.obs_6,
    row.obs_7,
    row.obs_8,
    row.obs_9,
    row.obs_10,
  ]
}

/**
 * Downloads a saved "Inprocess Inspection Report" as an .xlsx file, laid
 * out to mirror the printed form: doc-control header, the title banner,
 * the 3-row/4-pair key/value grid, the Dimensional and Visual Inspection
 * tables (Sl.No, Description, Drg.Specification, Inspection Method, 1st
 * Off Inspection x2, Observations x10), Inspection Result, and the
 * Operator/Production I.C/QC I.C sign-off block with Status of Inspection.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportInprocessInspectionReportToExcel(data: InprocessInspectionData) {
  const { utils, writeFile } = await import('xlsx')

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', '', '', '', '', '', '', 'DOC NO :', data.doc_no],
    ['', '', '', '', '', '', '', '', 'REV NO :', data.rev_no],
    ['', '', '', '', '', '', '', '', 'REV DATE :', data.rev_date],
    [`INPROCESS INSPECTION REPORT${data.title ? ` - ${data.title.toUpperCase()}` : ''}`, '', '', '', '', '', '', '', '', ''],
    ['Date', data.date, 'Part No & Name', data.part_no_name, 'Production Qty', data.production_qty, 'JO / WO Ref No :', data.jo_wo_ref_no, '', ''],
    ['Shift', data.shift, 'Tool No/ drawing no', data.tool_no_drawing_no, 'Accepted Qty', data.accepted_qty, 'Operator Name', data.operator_name, '', ''],
    ['Machine Name /No', data.machine_name_no, 'Process Name & No', data.process_name_no, 'Rejection Qty', data.rejection_qty, 'Rework Qty', data.rework_qty, '', ''],
    ['Sl.No', 'Description', 'Drg.Specification', 'Inspection Method', '1st Off 1', '1st Off 2', 'Obs 1', 'Obs 2', 'Obs 3', 'Obs 4', 'Obs 5', 'Obs 6', 'Obs 7', 'Obs 8', 'Obs 9', 'Obs 10'] as unknown as (string | number)[],
  ]

  const dimensionalHeaderRow = aoa.length
  aoa.push(['DIMENSIONAL INSPECTION'])
  data.dimensional_rows.forEach((row, i) => aoa.push(rowToAoa(row, i)))

  const visualHeaderRow = aoa.length
  aoa.push(['VISUAL INSPECTION'])
  data.visual_rows.forEach((row, i) => aoa.push(rowToAoa(row, i)))

  aoa.push(['Inspection Result', data.inspection_result])
  aoa.push(['Operator Sign', data.operator_sign, '', '', 'Status of Inspection', STATUS_LABEL[data.status]])
  aoa.push(['Production I/C Sign', data.production_ic_sign, '', 'QC I/C Sign', data.qc_ic_sign, '', 'Remarks:', data.remarks])

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [
    { wch: 14 },
    { wch: 20 },
    { wch: 16 },
    { wch: 16 },
    { wch: 9 },
    { wch: 9 },
    { wch: 7 },
    { wch: 7 },
    { wch: 7 },
    { wch: 7 },
    { wch: 7 },
    { wch: 7 },
    { wch: 7 },
    { wch: 7 },
    { wch: 7 },
    { wch: 7 },
  ]

  sheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 7 } },
    { s: { r: 3, c: 0 }, e: { r: 3, c: 9 } },
    { s: { r: dimensionalHeaderRow, c: 0 }, e: { r: dimensionalHeaderRow, c: 15 } },
    { s: { r: visualHeaderRow, c: 0 }, e: { r: visualHeaderRow, c: 15 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Inprocess Inspection Report')

  const safeTitle = (data.title || 'inprocess-inspection-report').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `Inprocess-Inspection-Report-${safeTitle || 'report'}.xlsx`)
}
