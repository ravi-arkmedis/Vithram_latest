import { read, utils, writeFile } from 'xlsx'
import type { BomRow } from '@/components/screens/BOMMasterScreen'

export const EMPTY_BOM_ROW: BomRow = {
  pos_no: '',
  item_id: '',
  item_code: '',
  part_name: '',
  drawing_no: '',
  drawing_reviewed_date: '',
  dimension: '',
  material: '',
  qty: '',
  uom: '',
  remarks: '',
}

/** An Inventory Item as used by BOM pickers and import matching. */
export interface BomInventoryItem {
  id: string
  item_code: string
  item_name: string
  uom: string
  moc_material_grade: string
  status: string
  item_type_name: string
}

export interface ProductOption {
  id: string
  product_code: string
  product_name: string
}

export function mapInventoryItem(it: Record<string, unknown>): BomInventoryItem {
  const uom = it.inventory_uoms as { name?: string; abbreviation?: string } | null
  const type = it.inventory_item_types as { name?: string } | null
  return {
    id: String(it.id),
    item_code: String(it.item_code ?? ''),
    item_name: String(it.item_name ?? ''),
    uom: uom?.abbreviation || uom?.name || '',
    moc_material_grade: String(it.moc_material_grade ?? ''),
    status: String(it.status ?? ''),
    item_type_name: String(type?.name ?? it.item_type_name ?? ''),
  }
}

/** Applies Inventory-owned fields (code, name, MOC, UOM) from the selected Inventory Item. */
export function rowFromInventoryItem(base: BomRow, item: BomInventoryItem): BomRow {
  return {
    ...base,
    item_id: item.id,
    item_code: item.item_code,
    part_name: item.item_name,
    material: item.moc_material_grade,
    uom: item.uom,
  }
}

// ─── Import ────────────────────────────────────────────────────────────────

function normaliseKey(k: string): string {
  return k.toLowerCase().replace(/[^a-z0-9]/g, '')
}

const IMPORTABLE_ROW_FIELDS = [
  'pos_no',
  'item_code',
  'part_name',
  'drawing_no',
  'drawing_reviewed_date',
  'dimension',
  'material',
  'qty',
  'uom',
  'remarks',
] as const

const HEADER_SYNONYMS: Record<(typeof IMPORTABLE_ROW_FIELDS)[number], string[]> = {
  pos_no: ['posno', 'position', 'sno', 'slno', 'sr no', 'srno', 'bomlineno', 'lineno'].map(normaliseKey),
  item_code: ['itemcode', 'code', 'materialcode', 'partcode'].map(normaliseKey),
  part_name: ['partname', 'itemname', 'part', 'item', 'name'].map(normaliseKey),
  drawing_no: ['drawingno', 'drgno', 'drawingnumber', 'drawing'].map(normaliseKey),
  drawing_reviewed_date: ['drawingrevieweddate', 'drawingreviewdate', 'revieweddate', 'reviewdate'].map(normaliseKey),
  dimension: ['dimension', 'dimensions', 'size'].map(normaliseKey),
  material: ['material', 'matl', 'mocmaterialgrade', 'moc', 'materialgrade'].map(normaliseKey),
  qty: ['qty', 'quantity'].map(normaliseKey),
  uom: ['uom', 'unit', 'units'].map(normaliseKey),
  remarks: ['remarks', 'remark', 'comments', 'comment', 'notes', 'note'].map(normaliseKey),
}

function mapImportedRow(raw: Record<string, unknown>): BomRow {
  const normalised: Record<string, string> = {}
  for (const [k, v] of Object.entries(raw)) normalised[normaliseKey(k)] = String(v ?? '').trim()
  const pick = (field: (typeof IMPORTABLE_ROW_FIELDS)[number]): string => {
    for (const syn of HEADER_SYNONYMS[field]) if (normalised[syn]) return normalised[syn]
    return ''
  }
  return {
    ...EMPTY_BOM_ROW,
    pos_no: pick('pos_no'),
    item_code: pick('item_code'),
    part_name: pick('part_name'),
    drawing_no: pick('drawing_no'),
    drawing_reviewed_date: pick('drawing_reviewed_date'),
    dimension: pick('dimension'),
    material: pick('material'),
    qty: pick('qty'),
    uom: pick('uom'),
    remarks: pick('remarks'),
  }
}

function rowHasContent(r: BomRow): boolean {
  return Object.entries(r).some(([k, v]) => k !== '_query' && String(v ?? '').trim() !== '')
}

export interface ImportRowIssue {
  field: string
  reason: string
}

export interface ImportedRowResult {
  row: BomRow
  /** 1-based row number as it appears in the spreadsheet (header is row 1). */
  excelRow: number
  errors: ImportRowIssue[]
}

export interface ImportedSheet {
  sheetName: string
  productId: string
  productCode: string
  productName: string
  /** Set when the sheet could not be mapped to a Product Master record with a valid Product Code. */
  productError: string | null
  rows: ImportedRowResult[]
}

/** Active-only lookup shared by manual selection and Excel import. */
export function findActiveItemByCode(items: BomInventoryItem[], code: string): BomInventoryItem | undefined {
  const q = code.trim().toLowerCase()
  if (!q) return undefined
  return items.find((it) => it.status.trim().toLowerCase() === 'active' && it.item_code.trim().toLowerCase() === q)
}

function buildImportedRow(
  raw: BomRow,
  excelRow: number,
  seenPosNos: Set<string>,
  items: BomInventoryItem[],
): ImportedRowResult {
  const errors: ImportRowIssue[] = []
  const resolved: BomRow = { ...raw }

  const posNo = raw.pos_no.trim()
  if (!posNo) errors.push({ field: 'BOM Line No.', reason: 'Required.' })
  else if (seenPosNos.has(posNo.toLowerCase())) {
    errors.push({ field: 'BOM Line No.', reason: `Duplicate BOM Line No. "${posNo}" within this sheet.` })
  } else seenPosNos.add(posNo.toLowerCase())

  const itemCode = raw.item_code.trim()
  if (!itemCode) errors.push({ field: 'Item Code', reason: 'Required.' })
  else {
    const match = findActiveItemByCode(items, itemCode)
    if (!match) errors.push({ field: 'Item Code', reason: `No active Inventory Item found for code "${itemCode}".` })
    else {
      Object.assign(resolved, rowFromInventoryItem(resolved, match))
      if (raw.uom.trim() && match.uom && raw.uom.trim().toLowerCase() !== match.uom.trim().toLowerCase()) {
        errors.push({
          field: 'UOM',
          reason: `UOM "${raw.uom.trim()}" does not match Inventory UOM "${match.uom}" for item code "${match.item_code}".`,
        })
      }
    }
  }

  const qtyText = raw.qty.trim()
  const qtyNum = Number(qtyText)
  if (!qtyText || Number.isNaN(qtyNum) || qtyNum <= 0) {
    errors.push({ field: 'Quantity', reason: 'Required and must be greater than zero.' })
  }
  return { row: resolved, excelRow, errors }
}

export function matchProductForSheet(products: ProductOption[], sheetName: string): ProductOption | undefined {
  const q = sheetName.trim().toLowerCase()
  if (!q) return undefined
  return products.find((p) => p.product_name.trim().toLowerCase() === q || p.product_code.trim().toLowerCase() === q)
}

/** Parses a workbook into one validated sheet per product. Never creates Products or Inventory Items. */
export async function parseBomWorkbook(
  file: File,
  products: ProductOption[],
  items: BomInventoryItem[],
): Promise<ImportedSheet[]> {
  const workbook = read(await file.arrayBuffer())
  return workbook.SheetNames.map((sheetName) => {
    const json = utils.sheet_to_json(workbook.Sheets[sheetName], { defval: '' }) as Record<string, unknown>[]
    const seen = new Set<string>()
    const rows = json
      .map((raw, idx) => ({ row: mapImportedRow(raw), excelRow: idx + 2 }))
      .filter(({ row }) => rowHasContent(row))
      .map(({ row, excelRow }) => buildImportedRow(row, excelRow, seen, items))
    // Compare resolved Inventory identities (not raw worksheet spelling) and flag
    // EVERY affected Excel row. No merging, quantity summing, or partial saves.
    const byItemId = new Map<string, ImportedRowResult[]>()
    for (const r of rows) {
      if (!r.row.item_id) continue
      const key = r.row.item_id
      byItemId.set(key, [...(byItemId.get(key) ?? []), r])
    }
    for (const duplicates of byItemId.values()) {
      if (duplicates.length < 2) continue
      const excelRows = duplicates.map((r) => r.excelRow).join(', ')
      for (const r of duplicates) {
        r.errors.push({
          field: 'Item Code',
          reason: `Repeated Inventory Item "${r.row.item_code}" on Excel rows ${excelRows}. Keep one component row and enter its complete per-Product Quantity.`,
        })
      }
    }
    const matched = matchProductForSheet(products, sheetName)
    let productError: string | null = null
    if (!matched) {
      productError = `No Product Master record matches sheet "${sheetName}". Name the sheet after an existing Product Name or Product Code.`
    } else if (!matched.product_code.trim()) {
      productError = `Product "${matched.product_name}" has no valid Product Code in Product Master, so its BOM cannot be saved.`
    }
    return {
      sheetName,
      productId: matched?.id ?? '',
      productCode: matched?.product_code ?? '',
      productName: matched?.product_name ?? sheetName,
      productError,
      rows,
    }
  }).filter((s) => s.rows.length > 0)
}

// ─── Export ────────────────────────────────────────────────────────────────

const TEMPLATE_HEADERS = [
  'BOM Line No.',
  'Item Code',
  'Drawing No.',
  'Drawing Reviewed Date',
  'Dimension',
  'Qty',
  'UOM',
  'Remarks',
]

function safeSheetName(name: string) {
  return name.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'BOM'
}

export function downloadBomTemplate() {
  const sheet = utils.aoa_to_sheet([TEMPLATE_HEADERS, ['1', 'ITEM-CODE-001', '', '', '', '1', 'NOS', '']])
  const wb = utils.book_new()
  utils.book_append_sheet(wb, sheet, 'Product Name or Code')
  writeFile(wb, 'BOM_Import_Template.xlsx')
}

/**
 * Downloads one saved BOM revision with its actual lines. The worksheet is named after the
 * Product Code (system-managed mapping), so the same file re-imports against that Product.
 */
export function downloadPopulatedBom(bom: {
  product_name: string
  product_code: string
  rev_no: string
  rows: BomRow[]
}) {
  const body = (bom.rows ?? []).map((r) => [
    r.pos_no,
    r.item_code,
    r.drawing_no,
    r.drawing_reviewed_date,
    r.dimension,
    r.qty,
    r.uom,
    r.remarks,
  ])
  const sheet = utils.aoa_to_sheet([TEMPLATE_HEADERS, ...body])
  const wb = utils.book_new()
  utils.book_append_sheet(wb, sheet, safeSheetName(bom.product_code || bom.product_name))
  const fileName = `BOM_${(bom.product_code || bom.product_name || 'bom').replace(/[^a-z0-9-_]+/gi, '_')}_Rev${bom.rev_no || ''}.xlsx`
  writeFile(wb, fileName)
}
