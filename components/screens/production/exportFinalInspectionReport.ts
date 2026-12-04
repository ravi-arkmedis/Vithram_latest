import { type FinalInspectionData, type FinalInspectionRow } from './FinalInspectionReportSheet'

const RESULT_LABEL: Record<FinalInspectionData['result_status'], string> = {
  '': '',
  accepted: 'ACCEPTED',
  rejected: 'REJECTED',
  suspected: 'SUSPECTED',
}

function rowToAoa(row: FinalInspectionRow, index: number): (string | number)[] {
  return [
    index + 1,
    row.parameter,
    row.specification,
    row.method,
    row.obs_1,
    row.obs_2,
    row.obs_3,
    row.obs_4,
    row.obs_5,
    row.result,
  ]
}

/**
 * Downloads a saved "Final Inspection Report" as an .xlsx file, laid out
 * to mirror the printed form: doc-control header, the title banner, the
 * Customer/PO-OC No/Inv No/Part Name/Part No/Inv Date/Date of
 * Inspection/Sample Size grid, the Dimensional and Visual inspection
 * tables, the NC Details/Result block, and the Inspector/Approval
 * sign-off row.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportFinalInspectionReportToExcel(data: FinalInspectionData) {
  const { utils, writeFile } = await import('xlsx')

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', '', '', '', '', '', 'DOC NO :', data.doc_no],
    ['', '', '', '', '', '', '', 'REV NO :', data.rev_no],
    ['', '', '', '', '', '', '', 'REV DATE :', data.rev_date],
    [`FINAL INSPECTION REPORT${data.title ? ` - ${data.title.toUpperCase()}` : ''}`, '', '', '', '', '', '', '', ''],
    ['Customer :', data.customer, 'PO / OC No :', data.po_oc_no, 'Inv no :', data.inv_no, '', '', ''],
    ['Part Name :', data.part_name, 'Part No :', data.part_no, 'Inv Date :', data.inv_date, '', '', ''],
    ['', '', 'Date of Inspection :', data.date_of_inspection, 'Sample Size:', data.sample_size, '', '', ''],
    ['Sl.No', 'Parameters', 'Specification', 'Method of Inspection', 'Obs 1', 'Obs 2', 'Obs 3', 'Obs 4', 'Obs 5', 'Result'] as unknown as (string | number)[],
  ]

  const dimensionalHeaderRow = aoa.length
  aoa.push(['A) DIMENSIONAL INSPECTION :'])
  data.dimensional_rows.forEach((row, i) => aoa.push(rowToAoa(row, i)))

  const visualHeaderRow = aoa.length
  aoa.push(['B) VISUAL :'])
  data.visual_rows.forEach((row, i) => aoa.push(rowToAoa(row, i)))

  aoa.push(['NC Details', 'Accepted Qty', data.nc_accepted_qty, '', 'Result:', RESULT_LABEL[data.result_status]])
  aoa.push(['', 'Rejected Qty', data.nc_rejected_qty])
  aoa.push(['', 'Rework Qty', data.nc_rework_qty])
  aoa.push(['Remarks :', data.remarks])
  aoa.push(['Inspector Sign:', data.inspector_sign, '', 'Approval sign :', data.approval_sign])

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [
    { wch: 16 },
    { wch: 18 },
    { wch: 16 },
    { wch: 18 },
    { wch: 8 },
    { wch: 8 },
    { wch: 8 },
    { wch: 8 },
    { wch: 8 },
    { wch: 12 },
  ]

  sheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 6 } },
    { s: { r: 3, c: 0 }, e: { r: 3, c: 8 } },
    { s: { r: dimensionalHeaderRow, c: 0 }, e: { r: dimensionalHeaderRow, c: 9 } },
    { s: { r: visualHeaderRow, c: 0 }, e: { r: visualHeaderRow, c: 9 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Final Inspection Report')

  const safeTitle = (data.title || 'final-inspection-report').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `Final-Inspection-Report-${safeTitle || 'report'}.xlsx`)
}
