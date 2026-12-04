import type { ProductProcessFlowChartData } from './ProductProcessFlowChartSheet'

/**
 * Downloads a saved Product Process Flow Chart form as an .xlsx file,
 * laid out to mirror the printed form: doc-control header, the "PRODUCT
 * PROCESS FLOW CHART" banner, Item Name / Item No, the Process No /
 * Process Description table (one row per step, in order), the Prepared
 * By / Approved By footer, and the CTQ/SOV/CSR legend.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportProductProcessFlowChartToExcel(data: ProductProcessFlowChartData) {
  const { utils, writeFile } = await import('xlsx')

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', 'DOC NO :', data.doc_no],
    ['', '', 'REV NO :', data.rev_no],
    ['', '', 'REV DATE :', data.rev_date],
    [`PRODUCT PROCESS FLOW CHART${data.title ? ` - ${data.title.toUpperCase()}` : ''}`, '', '', ''],
    ['Item Name :', data.item_name, '', ''],
    ['Item No :', data.item_no, '', ''],
    ['PROCESS NO', 'PROCESS DESCRIPTION', '', ''],
  ]

  data.steps.forEach((step) => {
    aoa.push([step.process_no, step.process_description, '', ''])
  })

  const preparedRow = aoa.length
  aoa.push(['Preapared By', data.prepared_by, '', ''])
  const approvedRow = aoa.length
  aoa.push(['Approved By', data.approved_by, '', ''])
  const legendRow = aoa.length
  aoa.push(['CTQ - CRITICAL TO QUALITY / SOV - SOURCE OF VARIATON / CSR - CUSTOMER SPECIFIC REQUIREMENT', '', '', ''])

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [{ wch: 14 }, { wch: 40 }, { wch: 12 }, { wch: 14 }]

  sheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 1 } },
    { s: { r: 3, c: 0 }, e: { r: 3, c: 3 } },
    { s: { r: preparedRow, c: 1 }, e: { r: preparedRow, c: 3 } },
    { s: { r: approvedRow, c: 1 }, e: { r: approvedRow, c: 3 } },
    { s: { r: legendRow, c: 0 }, e: { r: legendRow, c: 3 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Process Flow Chart')

  const safeTitle = (data.title || data.item_name || 'process-flow-chart')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
  writeFile(book, `Product-Process-Flow-Chart-${safeTitle || 'report'}.xlsx`)
}
