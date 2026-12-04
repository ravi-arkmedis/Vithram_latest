import {
  PLANNING_MONTHS,
  PLANNING_WEEKS_PER_MONTH,
  formatDesignPlanningDMY,
  getPlanningWeekKeys,
  type DesignDevelopmentPlanningData,
} from './DesignDevelopmentPlanningSheet'

/**
 * Downloads a saved Design & Development Planning sheet as an .xlsx file,
 * laid out to mirror the printed form: doc-control header, the banner,
 * the Customer/Project detail row, the Month/Week grouped header, and one
 * PLAN + one ACT row per activity with an "X" marking each checked week.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportDesignDevelopmentPlanningToExcel(data: DesignDevelopmentPlanningData) {
  const { utils, writeFile } = await import('xlsx')

  const weekKeys = getPlanningWeekKeys()
  const FIXED_COLS = 4 // SN, Activity, RESP, Type
  const totalCols = FIXED_COLS + weekKeys.length

  const BANNER_ROW = 4

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', '', '', '', '', 'DOC NO :', data.doc_no],
    ['', '', '', '', '', '', 'REV NO :', data.rev_no],
    ['', '', '', '', '', '', 'REV DATE :', data.rev_date],
    [
      'Customer Name :',
      data.customer_name,
      '',
      'Project no. :',
      data.project_no,
      'DT:',
      formatDesignPlanningDMY(data.project_date),
      'Project Description :',
      data.project_description,
    ],
    [`DESIGN & DEVELOPMENT PLANNING${data.title ? ` - ${data.title.toUpperCase()}` : ''}`],
  ]

  const monthHeaderRow: string[] = ['SN', 'Activity', 'RESP', '']
  const weekHeaderRow: (string | number)[] = ['', '', '', '']
  for (const month of PLANNING_MONTHS) {
    for (let w = 1; w <= PLANNING_WEEKS_PER_MONTH; w++) {
      monthHeaderRow.push(w === 1 ? month : '')
      weekHeaderRow.push(w)
    }
  }
  aoa.push(monthHeaderRow)
  aoa.push(weekHeaderRow)

  data.rows.forEach((row, i) => {
    const planRow: (string | number)[] = [i + 1, row.activity, row.resp, 'PLAN']
    const actRow: (string | number)[] = ['', '', '', 'ACT']
    for (const wk of weekKeys) {
      planRow.push(row.weeks[wk]?.plan ? 'X' : '')
      actRow.push(row.weeks[wk]?.act ? 'X' : '')
    }
    aoa.push(planRow)
    aoa.push(actRow)
  })

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [
    { wch: 5 },
    { wch: 24 },
    { wch: 8 },
    { wch: 6 },
    ...weekKeys.map(() => ({ wch: 5 })),
  ]

  const merges: Array<{ s: { r: number; c: number }; e: { r: number; c: number } }> = [
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 5 } },
    { s: { r: BANNER_ROW, c: 0 }, e: { r: BANNER_ROW, c: totalCols - 1 } },
  ]
  // Month header group merges (4 weeks per month) on the header row
  const headerRowIndex = BANNER_ROW + 1
  PLANNING_MONTHS.forEach((_, mi) => {
    const startCol = FIXED_COLS + mi * PLANNING_WEEKS_PER_MONTH
    merges.push({
      s: { r: headerRowIndex, c: startCol },
      e: { r: headerRowIndex, c: startCol + PLANNING_WEEKS_PER_MONTH - 1 },
    })
  })
  sheet['!merges'] = merges

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Design Planning')

  const safeTitle = (data.title || data.project_no || 'design-development-planning')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
  writeFile(book, `Design-Development-Planning-${safeTitle || 'report'}.xlsx`)
}
