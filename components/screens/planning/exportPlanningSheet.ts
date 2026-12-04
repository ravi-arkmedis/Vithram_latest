import { formatDMY, type PlanningSheetData } from './PlanningSheetSheet'

/**
 * Downloads a saved Planning Sheet as an .xlsx file, laid out to mirror the
 * printed form: doc-control header, customer/input details, the item and
 * packing-material tables, outsourcing, logistics, the supplier rework &
 * delivery grid, NCR block and Lesson Learnt section.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportPlanningSheetToExcel(data: PlanningSheetData) {
  const { utils, writeFile } = await import('xlsx')

  const aoa: (string | number)[][] = []
  const merges: Array<{ s: { r: number; c: number }; e: { r: number; c: number } }> = []

  const pushMergedTitle = (label: string, cols = 8) => {
    aoa.push([label, ...Array(cols - 1).fill('')])
    merges.push({ s: { r: aoa.length - 1, c: 0 }, e: { r: aoa.length - 1, c: cols - 1 } })
  }

  // Header
  aoa.push(['VI', 'VITHRAM INDIA', '', '', '', '', 'DOC NO :', data.doc_no])
  aoa.push(['', '', '', '', '', '', 'REV NO :', data.rev_no])
  aoa.push(['', '', '', '', '', '', 'REV DATE :', data.rev_date])
  merges.push({ s: { r: 0, c: 0 }, e: { r: 2, c: 0 } })
  merges.push({ s: { r: 0, c: 1 }, e: { r: 2, c: 5 } })

  pushMergedTitle(`PLANNING SHEET${data.title ? ` - ${data.title.toUpperCase()}` : ''}   (No: ${data.sheet_no || '—'})`)

  // Customer & Product Details / Input
  pushMergedTitle('CUSTOMER & PRODUCT DETAILS', 4)
  aoa.push(['Customer Name :', data.customer_name])
  aoa.push(['Product Description :', data.product_description])
  aoa.push(['Packing Description :', data.packing_description])
  pushMergedTitle('INPUT', 4)
  aoa.push(['P.O :', data.po_number])
  aoa.push(['Delivery dt :', formatDMY(data.delivery_date)])
  aoa.push(['Logistics :', data.logistics])
  aoa.push(['Plannned on :', formatDMY(data.planned_on)])

  // Items
  pushMergedTitle('ITEMS')
  aoa.push([
    'S.No',
    'Description',
    'Spec',
    'Required Qty',
    'Stock in hand Qty',
    'To Procure Qty',
    'Supplier PO #',
    'Required Date',
    'Remarks',
  ])
  data.items.forEach((row, ri) => {
    aoa.push([
      ri + 1,
      row.description,
      row.spec,
      row.required_qty,
      row.stock_qty,
      row.procure_qty,
      row.supplier_po,
      formatDMY(row.required_date),
      row.remarks,
    ])
  })

  // Packing material
  pushMergedTitle('PACKING MATERIAL')
  aoa.push([
    'S.No',
    'Description',
    'Spec',
    'Required Qty',
    'Stock in hand Qty',
    'To Procure Qty',
    'Supplier PO #',
    'Required Date',
    'Remarks',
  ])
  data.packing_rows.forEach((row, ri) => {
    aoa.push([
      ri + 1,
      row.description,
      row.spec,
      row.required_qty,
      row.stock_qty,
      row.procure_qty,
      row.supplier_po,
      formatDMY(row.required_date),
      row.remarks,
    ])
  })

  // Outsourcing
  pushMergedTitle('OUTSOURCING')
  aoa.push(['Part Name / No :', data.outsourcing_part_name, '', 'Qty :', data.outsourcing_qty])
  aoa.push(['Drg No :', data.outsourcing_drg_no])
  aoa.push([
    'S.No',
    'Operation name / No.',
    'Qty',
    'Supplier Code',
    'Supplier Name',
    'Poll',
    'Target Start',
    'Target End',
    'Critical Stage',
    'ABC Company rep',
    'Remarks',
  ])
  data.outsourcing_rows.forEach((row, ri) => {
    aoa.push([
      ri + 1,
      row.operation_name,
      row.qty,
      row.supplier_code,
      row.supplier_name,
      row.poll,
      formatDMY(row.target_start),
      formatDMY(row.target_end),
      row.critical_stage,
      row.abc_rep,
      row.remarks,
    ])
  })

  // Logistics
  pushMergedTitle('LOGISTICS')
  aoa.push(['', 'Plan', 'Actual'])
  aoa.push(['Service Provider Name :', data.logistics_service_provider_plan, data.logistics_service_provider_actual])
  aoa.push(['Budget :', data.logistics_budget_plan, data.logistics_budget_actual])
  aoa.push(['FIR Ref # :', data.fir_ref_no])
  aoa.push(['Deaptach ref # :', data.dispatch_ref_no])
  aoa.push(['Invoice # :', data.invoice_no])
  aoa.push(['As per Packing Checklist verified :', data.packing_checklist_verified ? 'Yes' : 'No'])

  // Footer 1
  aoa.push(['Prepared By :', data.prepared_by_1, '', 'Reviewed & Approved By :', data.reviewed_by_1])
  aoa.push(['Date :', formatDMY(data.prepared_date_1), '', 'Date :', formatDMY(data.reviewed_date_1)])

  // Supplier rework & delivery
  pushMergedTitle('SUPPLIER REWORK & DELIVERY')
  aoa.push([
    'S.No',
    'Supplier Code / Name',
    'Part Name / No',
    'Operation Name',
    'Planned Qty',
    'Produced Qty',
    'Accepted Qty',
    'Rejected Qty',
    'Rework Reason',
    'Rework',
    'Its Status',
    'Verified by',
    'Delivery Target',
    'Delivery Actual',
    'Remarks',
  ])
  data.rework_rows.forEach((row, ri) => {
    aoa.push([
      ri + 1,
      row.supplier_code,
      row.part_name,
      row.operation_name,
      row.planned_qty,
      row.produced_qty,
      row.accepted_qty,
      row.rejected_qty,
      row.rework_reason,
      row.rework_detail,
      row.rework_status,
      row.verified_by,
      formatDMY(row.delivery_target),
      formatDMY(row.delivery_actual),
      row.remarks,
    ])
  })

  // NCR
  aoa.push(['Supplier NCR # :', data.supplier_ncr_no, '', 'NCR raised By :', data.ncr_raised_by, '', 'NCR Closure Status :', data.ncr_closure_status])

  // Lesson learnt
  pushMergedTitle('LESSON LEARNT')
  aoa.push(['POSITIVES', 'NEGATIVES'])
  aoa.push([data.lesson_positives, data.lesson_negatives])

  // Footer 2
  aoa.push(['Prepared By :', data.prepared_by_2, '', 'Reviewed by :', data.reviewed_by_2])
  aoa.push(['Date :', formatDMY(data.prepared_date_2), '', 'Date :', formatDMY(data.reviewed_date_2)])

  const sheet = utils.aoa_to_sheet(aoa)
  sheet['!cols'] = [
    { wch: 20 },
    { wch: 20 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 16 },
  ]
  sheet['!merges'] = merges

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Planning Sheet')

  const safeTitle = (data.title || data.sheet_no || 'planning-sheet')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
  writeFile(book, `Planning-Sheet-${safeTitle || 'sheet'}.xlsx`)
}
