import { formatDMY, type DailyProductionPlanData } from './DailyProductionPlanSheet'

/**
 * Downloads a saved Daily Production Plan cum Report as an .xlsx file, laid
 * out to mirror the printed form: doc-control header, the
 * "DAILY PRODUCTION PLAN CUM REPORT" banner, the grouped "Actual Qty" /
 * "N.C Products in Qty" column headers, and one row per day/operation entry.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportDailyProductionPlanToExcel(data: DailyProductionPlanData) {
  const { utils, writeFile } = await import('xlsx')

  // Rows 0-2 hold the doc-control block, row 3 the banner, rows 4-5 the
  // (grouped) column headers; data rows therefore begin at row 6.
  const BANNER_ROW = 3

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', '', '', '', '', 'DOC NO :', data.doc_no],
    ['', '', '', '', '', '', 'REV NO :', data.rev_no],
    ['', '', '', '', '', '', 'REV DATE :', data.rev_date],
    [
      `DAILY PRODUCTION PLAN CUM REPORT${data.title ? ` - ${data.title.toUpperCase()}` : ''}`,
      '', '', '', '', '', '', '', '', '', '', '', '', '',
    ],
    [
      'Date', 'Operator Name', 'Customer Name', 'Part Name', 'OC No.(or) PO.No', 'Operation',
      'Planned Qty (NOS)', 'Actual Qty', '', 'N.C Products in Qty', '', 'Running Time in HRS',
      'Down Time in HRS', 'Reason', 'Remarks',
    ],
    ['', '', '', '', '', '', '', 'Produced', 'Accepted', 'Rejected', 'Rework', '', '', '', ''],
  ]

  data.rows.forEach((row) => {
    aoa.push([
      formatDMY(row.entry_date),
      row.operator_name,
      row.customer_name,
      row.part_name,
      row.oc_po_no,
      row.operation,
      row.planned_qty,
      row.produced_qty,
      row.accepted_qty,
      row.rejected_qty,
      row.rework_qty,
      row.running_time_hrs,
      row.down_time_hrs,
      row.reason,
      row.remarks,
    ])
  })

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [
    { wch: 12 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 12 },
    { wch: 12 },
    { wch: 16 },
    { wch: 16 },
  ]

  sheet['!merges'] = [
    // Logo cell + company title in the header block
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 5 } },
    // Full-width banner
    { s: { r: BANNER_ROW, c: 0 }, e: { r: BANNER_ROW, c: 14 } },
    // Grouped column headers
    { s: { r: 4, c: 7 }, e: { r: 4, c: 8 } },
    { s: { r: 4, c: 9 }, e: { r: 4, c: 10 } },
    // Rowspan-2 headers for the non-grouped columns
    { s: { r: 4, c: 0 }, e: { r: 5, c: 0 } },
    { s: { r: 4, c: 1 }, e: { r: 5, c: 1 } },
    { s: { r: 4, c: 2 }, e: { r: 5, c: 2 } },
    { s: { r: 4, c: 3 }, e: { r: 5, c: 3 } },
    { s: { r: 4, c: 4 }, e: { r: 5, c: 4 } },
    { s: { r: 4, c: 5 }, e: { r: 5, c: 5 } },
    { s: { r: 4, c: 6 }, e: { r: 5, c: 6 } },
    { s: { r: 4, c: 11 }, e: { r: 5, c: 11 } },
    { s: { r: 4, c: 12 }, e: { r: 5, c: 12 } },
    { s: { r: 4, c: 13 }, e: { r: 5, c: 13 } },
    { s: { r: 4, c: 14 }, e: { r: 5, c: 14 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Daily Production Plan')

  const safeTitle = (data.title || 'production-report').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `Daily-Production-Plan-cum-Report-${safeTitle || 'report'}.xlsx`)
}
