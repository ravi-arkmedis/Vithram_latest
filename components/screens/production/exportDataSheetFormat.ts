import type { DataSheetFormatData, DataSheetPumpColumn } from './DataSheetFormatSheet'

const PROCESS_FIELDS: { key: keyof DataSheetPumpColumn; label: string }[] = [
  { key: 'service', label: 'Service' },
  { key: 'product', label: 'Product' },
  { key: 'flow_rate', label: 'Flow Rate' },
  { key: 'discharge_head', label: 'Discharge Head' },
  { key: 'viscosity', label: 'Viscosity (In pump)' },
  { key: 'product_temp', label: 'Product Temp' },
  { key: 'suction', label: 'Suction' },
]

const SPEC_FIELDS: { key: keyof DataSheetPumpColumn; label: string }[] = [
  { key: 'ps_product', label: 'Product' },
  { key: 'moc', label: 'MOC' },
  { key: 'pump_model', label: 'Pump Model' },
  { key: 'impeller_type', label: 'Impeller Type' },
  { key: 'impeller_dia', label: 'Impeller Dia' },
  { key: 'hsg_end_conn', label: 'Hsg End Conn' },
  { key: 'hsg_end_conn_size', label: 'Hsg End Conn Size' },
  { key: 'mech_seal_design', label: 'Mech Seal Design' },
  { key: 'mech_seal_faces', label: 'Mech Seal Faces' },
  { key: 'elastomer', label: 'Elastomer' },
  { key: 'motor_size', label: 'Motor Size' },
  { key: 'geared_motor_specs', label: 'Geared Motor Ele Spcs' },
  { key: 'accessories', label: 'Accessories' },
  { key: 'surface_finish', label: 'Surface finish' },
  { key: 'mounting', label: 'Mounting' },
  { key: 'motor_cover', label: 'Motor Cover' },
  { key: 'scope_of_supply', label: 'Our Scope of Supply' },
]

/**
 * Downloads a saved "Technical Offer – Data Sheet" as an .xlsx file, laid
 * out to mirror the printed form: customer / quote header, then the
 * Process Parameters and Pump Selection & Spcs sections each as a label
 * column against one column per pump.
 *
 * `xlsx` is imported dynamically so it stays out of the initial client
 * bundle — it is only needed the moment a user clicks "Download Excel".
 */
export async function exportDataSheetFormatToExcel(data: DataSheetFormatData) {
  const { utils, writeFile } = await import('xlsx')

  const aoa: (string | number)[][] = [
    [data.customer_name],
    [`Kind Attn: ${data.kind_attn}`],
    [`Quote No : ${data.quote_no}`],
    [`Enq Ref : ${data.enq_ref}`],
    [`TECHNICAL OFFER – DATA SHEET${data.title ? ` - ${data.title.toUpperCase()}` : ''}`],
    [],
    ['PROCESS PARAMETERS', ...data.pumps.map((p, i) => p.pump_label || `Pump ${i + 1}`)],
  ]

  for (const f of PROCESS_FIELDS) {
    aoa.push([f.label, ...data.pumps.map((p) => p[f.key])])
  }

  aoa.push([])
  aoa.push(['PUMP SELECTION & SPCS', ...data.pumps.map((p, i) => p.pump_label || `Pump ${i + 1}`)])
  for (const f of SPEC_FIELDS) {
    aoa.push([f.label, ...data.pumps.map((p) => p[f.key])])
  }

  aoa.push([])
  aoa.push(['Prepared by', data.prepared_by])

  const sheet = utils.aoa_to_sheet(aoa)
  sheet['!cols'] = [{ wch: 24 }, ...data.pumps.map(() => ({ wch: 22 }))]

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Data Sheet Format')

  const safeTitle = (data.title || data.quote_no || 'data-sheet-format').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
  writeFile(book, `Data-Sheet-Format-${safeTitle || 'report'}.xlsx`)
}
