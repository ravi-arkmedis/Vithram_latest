import { formatWeldingLogDMY, type WeldingLogData } from './WeldingLogSheet'

/**
 * Downloads a saved Welding Log Sheet as an .xlsx file, laid out to mirror
 * the printed form: doc-control header, the "WELDING LOG SHEET" banner,
 * the flat log table (Date, Start Time, Item, Mate Grade, Qty, Type of
 * Welding, Weld Rod Size, Current, Voltage, End Time, Welder Name), and
 * the Prepared By / Approved By footer.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportWeldingLogSheetToExcel(data: WeldingLogData) {
  const { utils, writeFile } = await import('xlsx')

  // Rows 0-2: doc-control block. Row 3: banner. Row 4: column headers.
  // Data rows begin at row 5.
  const BANNER_ROW = 3
  const HEADER_ROW = 4

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', '', '', '', '', '', 'DOC NO :', data.doc_no],
    ['', '', '', '', '', '', '', 'REV NO :', data.rev_no],
    ['', '', '', '', '', '', '', 'REV DATE :', data.rev_date],
    [`WELDING LOG SHEET${data.title ? ` - ${data.title.toUpperCase()}` : ''}`, '', '', '', '', '', '', '', '', '', ''],
    [
      'Date',
      'Start Time',
      'Item',
      'Mate Grade',
      'Qty',
      'Type of Welding',
      'Weld Rod Size (MM)',
      'Current (AMPS)',
      'Voltage (VOLTS)',
      'End Time',
      'Welder Name',
    ],
  ]

  data.rows.forEach((row) => {
    aoa.push([
      formatWeldingLogDMY(row.date),
      row.start_time,
      row.item,
      row.mate_grade,
      row.qty,
      row.type_of_welding,
      row.weld_rod_size,
      row.current_amps,
      row.voltage_volts,
      row.end_time,
      row.welder_name,
    ])
  })

  const footerRow = aoa.length
  aoa.push(['Prepared By', data.prepared_by, '', '', '', 'Approved By', data.approved_by, '', '', '', ''])

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [
    { wch: 12 },
    { wch: 12 },
    { wch: 20 },
    { wch: 12 },
    { wch: 8 },
    { wch: 16 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
    { wch: 12 },
    { wch: 16 },
  ]

  sheet['!merges'] = [
    // Logo cell + company title in the header block
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 6 } },
    // Full-width banner
    { s: { r: BANNER_ROW, c: 0 }, e: { r: BANNER_ROW, c: 10 } },
    // Footer row
    { s: { r: footerRow, c: 1 }, e: { r: footerRow, c: 4 } },
    { s: { r: footerRow, c: 6 }, e: { r: footerRow, c: 10 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Welding Log Sheet')

  const safeTitle = (data.title || 'welding-log-sheet').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `Welding-Log-Sheet-${safeTitle || 'report'}.xlsx`)
}
