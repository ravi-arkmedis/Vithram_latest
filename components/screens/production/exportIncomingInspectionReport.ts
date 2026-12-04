import { type IncomingInspectionData } from './IncomingInspectionReportSheet'

const STATUS_LABEL: Record<IncomingInspectionData['status'], string> = {
  '': '',
  accepted: 'ACCEPTED',
  rejected: 'REJECTED',
  conditionally_accepted: 'CONDITIONALLY ACCEPTED',
}

/**
 * Downloads a saved "Incoming Inspection Report" as an .xlsx file, laid
 * out to mirror the printed form: doc-control header, the title banner,
 * the 3-row/3-pair key/value grid, the flat observation table
 * (Parameters, Specification, Method of Inspection, Observation 1-5,
 * Remarks), and the Accepted/Rejected/Conditionally Accepted status
 * with Inspected By / Approved By signatures.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportIncomingInspectionReportToExcel(data: IncomingInspectionData) {
  const { utils, writeFile } = await import('xlsx')

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', '', '', '', '', '', 'DOC NO :', data.doc_no],
    ['', '', '', '', '', '', '', 'REV NO :', data.rev_no],
    ['', '', '', '', '', '', '', 'REV DATE :', data.rev_date],
    [`INCOMING INSPECTION REPORT${data.title ? ` - ${data.title.toUpperCase()}` : ''}`, '', '', '', '', '', '', '', ''],
    ['Supplier Name:', data.supplier_name, '', 'Process Name :', data.process_name, '', 'Date:', data.date, ''],
    ['Part No. / DRG No.:', data.part_no_drg_no, '', 'D.C. No. / Invoice No.:', data.dc_no_invoice_no, '', 'D.C. Date / Invoice Date:', data.dc_date_invoice_date, ''],
    ['Part Name :', data.part_name, '', 'Quantity Received:', data.quantity_received, '', 'Sample Size:', data.sample_size, ''],
    ['S.No', 'Parameters', 'Specification', 'Method of Inspection', 'Obs 1', 'Obs 2', 'Obs 3', 'Obs 4', 'Obs 5', 'Remarks'] as unknown as (string | number)[],
  ]

  data.rows.forEach((row, i) => {
    aoa.push([
      i + 1,
      row.parameters,
      row.specification,
      row.method_of_inspection,
      row.obs_1,
      row.obs_2,
      row.obs_3,
      row.obs_4,
      row.obs_5,
      row.remarks,
    ])
  })

  const statusRow = aoa.length
  aoa.push(['Status:', STATUS_LABEL[data.status]])
  aoa.push(['Inspected By:', data.inspected_by, '', 'Approved By:', data.approved_by])
  aoa.push(['ALL DIMENSIONS ARE IN mm'])

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [
    { wch: 6 },
    { wch: 22 },
    { wch: 18 },
    { wch: 18 },
    { wch: 8 },
    { wch: 8 },
    { wch: 8 },
    { wch: 8 },
    { wch: 8 },
    { wch: 18 },
  ]

  sheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 6 } },
    { s: { r: 3, c: 0 }, e: { r: 3, c: 8 } },
    { s: { r: statusRow, c: 0 }, e: { r: statusRow, c: 9 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Incoming Inspection Report')

  const safeTitle = (data.title || 'incoming-inspection-report').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `Incoming-Inspection-Report-${safeTitle || 'report'}.xlsx`)
}
