import type { GRNDocumentData } from './GRNDocumentSheet'

function num(v: string): number {
  const n = Number.parseFloat(v)
  return Number.isFinite(n) ? n : 0
}

/**
 * Downloads a saved GRN as an .xlsx file, laid out to mirror the printed
 * "Goods Received Note" form: Supplier Name / PO.NO/DC.NO / GRN NO header,
 * Invoice No/Date / Date row, the line-items table with a computed Total
 * row, Remark, and the Received By / Inspected By / Approved By footer.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportGRNDocumentToExcel(data: GRNDocumentData) {
  const { utils, writeFile } = await import('xlsx')

  const aoa: (string | number)[][] = [
    [`GOODS RECEIVED NOTE${data.title ? ` - ${data.title.toUpperCase()}` : ''}`],
    ['Supplier Name:', data.supplier_name, 'PO.NO/DC.NO:', data.po_dc_no, 'GRN NO', data.grn_no],
    ['Invoice No/Date:', data.invoice_no_date, '', '', 'Date', data.grn_date ? new Date(data.grn_date).toLocaleDateString('en-GB') : ''],
    [],
    ['S NO', 'Process Description', 'UOM', 'RECEIVED QTY', 'Accepted Qty', 'REJ/NEW QTY', 'STATUS'],
  ]

  const totals = { received: 0, accepted: 0, rejNew: 0 }
  data.rows.forEach((row, i) => {
    totals.received += num(row.received_qty)
    totals.accepted += num(row.accepted_qty)
    totals.rejNew += num(row.rej_new_qty)
    aoa.push([i + 1, row.process_description, row.uom, row.received_qty, row.accepted_qty, row.rej_new_qty, row.status])
  })

  aoa.push(['', '', 'TOTAL', totals.received, totals.accepted, totals.rejNew, ''])
  aoa.push([])
  aoa.push(['REMARK', data.remark])
  aoa.push([])
  aoa.push(['RECEIVED BY', data.received_by, 'INSPECTED BY', data.inspected_by, 'APPROVED BY', data.approved_by])

  const sheet = utils.aoa_to_sheet(aoa)
  sheet['!cols'] = [
    { wch: 22 },
    { wch: 30 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 16 },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'GRN')

  const safeTitle = (data.title || data.grn_no || 'grn').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `GRN-${safeTitle || 'report'}.xlsx`)
}
