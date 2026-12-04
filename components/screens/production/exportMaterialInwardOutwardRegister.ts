import {
  formatMaterialInwardOutwardDMY,
  type MaterialInwardOutwardRegisterData,
} from './MaterialInwardOutwardRegisterSheet'

/**
 * Downloads a saved Material Inward & Outward Register as an .xlsx file,
 * laid out to mirror the printed form: doc-control header, the title
 * banner, and the flat table of DC/PO details through Status and
 * Remarks.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportMaterialInwardOutwardRegisterToExcel(data: MaterialInwardOutwardRegisterData) {
  const { utils, writeFile } = await import('xlsx')

  // Rows 0-2: doc-control block. Row 3: banner. Row 4: column headers.
  const BANNER_ROW = 3

  const aoa: (string | number)[][] = [
    ['VI', 'VITHRAM INDIA', '', '', '', '', '', '', 'DOC NO :', data.doc_no],
    ['', '', '', '', '', '', '', '', 'REV NO :', data.rev_no],
    ['', '', '', '', '', '', '', '', 'REV DATE :', data.rev_date],
    [
      `MATERIAL INWARD & OUTWARD REGISTER${data.title ? ` - ${data.title.toUpperCase()}` : ''}`,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
    ],
    [
      'VITHRAM DC/PO NUMBER',
      'VITHRAM DC/PO Date',
      'Supplier Name',
      'Item',
      "Supply Quantity No's",
      'GRN NUMBER',
      'GRN Date',
      "Received Quantity No's",
      'Invoice Ref',
      'Invoice Date Ref',
      'DC Ref-1',
      'DC Ref-2',
      'Status',
      'Remarks',
    ],
  ]

  data.rows.forEach((row) => {
    aoa.push([
      row.dc_po_number,
      formatMaterialInwardOutwardDMY(row.dc_po_date),
      row.supplier_name,
      row.item,
      row.supply_quantity,
      row.grn_number,
      formatMaterialInwardOutwardDMY(row.grn_date),
      row.received_quantity,
      row.invoice_ref,
      formatMaterialInwardOutwardDMY(row.invoice_date_ref),
      row.dc_ref_1,
      row.dc_ref_2,
      row.status,
      row.remarks,
    ])
  })

  const sheet = utils.aoa_to_sheet(aoa)

  sheet['!cols'] = [
    { wch: 20 },
    { wch: 14 },
    { wch: 18 },
    { wch: 28 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 14 },
    { wch: 12 },
    { wch: 14 },
    { wch: 10 },
    { wch: 10 },
    { wch: 16 },
    { wch: 20 },
  ]

  sheet['!merges'] = [
    // Logo cell + company title in the header block
    { s: { r: 0, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 2, c: 7 } },
    // Full-width banner
    { s: { r: BANNER_ROW, c: 0 }, e: { r: BANNER_ROW, c: 13 } },
  ]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Material Inward-Outward')

  const safeTitle = (data.title || 'material-inward-outward-register').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `Material-Inward-Outward-Register-${safeTitle || 'report'}.xlsx`)
}
