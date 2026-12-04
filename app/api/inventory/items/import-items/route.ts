import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { getQtyRuleForUom, validateLevelValue, validatePlanningLevels } from '@/lib/inventory/item-rules'
import { findUomLockedItems, UOM_LOCK_MESSAGE } from '@/lib/inventory/uom-lock'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

type FieldKey =
  | 'item_code' | 'item_name' | 'item_type' | 'uom' | 'min_level' | 'reorder_level'
  | 'fulfillment' | 'qc_required' | 'max_level' | 'category' | 'moc' | 'lead_time'
  | 'store_location' | 'rack_bin' | 'hsn' | 'selling_rate' | 'gst'

// Canonical column names (lower-case, without the mandatory asterisk).
const COLUMNS: Record<FieldKey, string> = {
  item_code: 'Item Code',
  item_name: 'Item Name',
  item_type: 'Item Type',
  uom: 'UOM',
  min_level: 'Minimum Level',
  reorder_level: 'Reorder Level',
  fulfillment: 'Preferred Fulfillment Method',
  qc_required: 'QC Required',
  max_level: 'Maximum Level',
  category: 'Category',
  moc: 'MOC / Material Grade',
  lead_time: 'Lead Time in Days',
  store_location: 'Store Location',
  rack_bin: 'Rack/Bin',
  hsn: 'HSN/SAC Code',
  selling_rate: 'Default Selling Rate',
  gst: 'Default GST Percentage',
}

const MANDATORY_FOR_NEW: FieldKey[] = [
  'item_name', 'item_type', 'uom', 'min_level', 'reorder_level', 'fulfillment', 'qc_required',
]

const KEY_BY_HEADER = new Map<string, FieldKey>(
  (Object.keys(COLUMNS) as FieldKey[]).map(k => [COLUMNS[k].toLowerCase(), k]),
)

function normalizeHeader(h: string): string {
  return String(h ?? '').replace(/\*/g, '').replace(/\s+/g, ' ').trim().toLowerCase()
}

interface RowError {
  row: number
  item_code: string
  column: string
  reason: string
}

interface InputRow {
  row: number
  cells: Record<string, unknown>
}

function cellText(v: unknown): string {
  if (v === null || v === undefined) return ''
  return String(v).trim()
}

function parseNumber(text: string): number | null {
  if (!/^-?\d+(\.\d+)?$/.test(text)) return null
  const n = Number(text)
  return Number.isFinite(n) ? n : null
}

function byName(rows: any[], text: string, ...cols: string[]) {
  const needle = text.trim().toLowerCase()
  return rows.find(r => cols.some(c => String(r[c] ?? '').trim().toLowerCase() === needle))
}

function savedGst(row: any): number | null {
  const cgst = row.cgst_rate === null || row.cgst_rate === undefined ? null : Number(row.cgst_rate)
  const sgst = row.sgst_rate === null || row.sgst_rate === undefined ? null : Number(row.sgst_rate)
  const igst = row.igst_rate === null || row.igst_rate === undefined ? null : Number(row.igst_rate)
  if (igst !== null) return igst
  if (cgst !== null || sgst !== null) return (cgst ?? 0) + (sgst ?? 0)
  return null
}

// POST /api/inventory/items/import-items
// body: { mode: 'preview' | 'apply', headers: string[], rows: { row, cells }[] }
// Validates the whole file first. Any error (including duplicate Item Codes) rejects everything.
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => null)
  const mode: 'preview' | 'apply' = body?.mode === 'apply' ? 'apply' : 'preview'
  const headers: string[] = Array.isArray(body?.headers) ? body.headers : []
  const inputRows: InputRow[] = Array.isArray(body?.rows) ? body.rows : []

  const errors: RowError[] = []
  const fileError = (reason: string, column = '') => errors.push({ row: 1, item_code: '', column, reason })

  // ── Header checks ──────────────────────────────────────────────────────────
  const headerToKey = new Map<string, FieldKey>() // original header text -> key
  for (const h of headers) {
    const norm = normalizeHeader(h)
    if (!norm) continue
    const key = KEY_BY_HEADER.get(norm)
    if (!key) {
      fileError(`Unrecognised column "${String(h).trim()}". Use the downloaded template; stock quantities and Status are not part of this import.`, String(h).trim())
      continue
    }
    headerToKey.set(h, key)
  }
  if (![...headerToKey.values()].includes('item_code')) {
    fileError('The "Item Code" column is missing.', 'Item Code')
  }
  if (inputRows.length === 0) fileError('The file has no data rows.')
  if (inputRows.length > 2000) fileError('A single import is limited to 2000 rows.')

  if (errors.length > 0) {
    return NextResponse.json({ error: 'The file was rejected. No Items were created or updated.', errors, new_items: [], updates: [] }, { status: 400 })
  }

  // Normalise each row to canonical keys
  const rows = inputRows.map(r => {
    const v: Partial<Record<FieldKey, string>> = {}
    for (const [header, key] of headerToKey) {
      v[key] = cellText(r.cells?.[header])
    }
    return { row: Number(r.row), v }
  })

  const service = getServiceClient()

  // ── Reference data ─────────────────────────────────────────────────────────
  const [typesR, catsR, uomsR, fulfR, locsR, itemsR] = await Promise.all([
    service.from('inventory_item_types').select('id, name'),
    service.from('inventory_categories').select('id, name'),
    service.from('inventory_uoms').select('id, name, abbreviation'),
    service.from('inventory_fulfillment_methods').select('id, name'),
    service.from('inventory_store_locations').select('id, name'),
    service.from('inventory_items').select('*'),
  ])
  const refError = [typesR, catsR, uomsR, fulfR, locsR, itemsR].find(r => r.error)
  if (refError?.error) {
    return NextResponse.json({ error: refError.error.message }, { status: 500 })
  }
  const types = typesR.data ?? []
  const cats = catsR.data ?? []
  const uoms = uomsR.data ?? []
  const fulfs = fulfR.data ?? []
  const locs = locsR.data ?? []
  const existingByCode = new Map<string, any>()
  for (const it of itemsR.data ?? []) existingByCode.set(String((it as any).item_code).trim().toLowerCase(), it)

  // ── Item Code presence + duplicates within the file ────────────────────────
  const rowsByCode = new Map<string, number[]>()
  for (const r of rows) {
    const code = (r.v.item_code ?? '').trim()
    if (!code) {
      errors.push({ row: r.row, item_code: '', column: COLUMNS.item_code, reason: 'Item Code is required on every row.' })
      continue
    }
    const k = code.toLowerCase()
    rowsByCode.set(k, [...(rowsByCode.get(k) ?? []), r.row])
  }
  for (const r of rows) {
    const code = (r.v.item_code ?? '').trim()
    const list = rowsByCode.get(code.toLowerCase())
    if (code && list && list.length > 1) {
      errors.push({
        row: r.row,
        item_code: code,
        column: COLUMNS.item_code,
        reason: `Duplicate Item Code in the file (rows ${list.join(', ')}). Correct the file and upload again.`,
      })
    }
  }

  // ── Per-row validation ─────────────────────────────────────────────────────
  interface NewPlan { row: number; payload: Record<string, any>; summary: { row: number; item_code: string; item_name: string; item_type: string } }
  interface UpdatePlan { row: number; id: string; payload: Record<string, any>; before: Record<string, any>; summary: { row: number; item_code: string; item_name: string; changed: string[] } }
  const newPlans: NewPlan[] = []
  const updatePlans: UpdatePlan[] = []
  const uomChangeCandidates: { row: number; code: string; id: string; current_stock: unknown }[] = []

  for (const r of rows) {
    const code = (r.v.item_code ?? '').trim()
    if (!code) continue
    if ((rowsByCode.get(code.toLowerCase())?.length ?? 0) > 1) continue

    const existing = existingByCode.get(code.toLowerCase())
    const isNew = !existing
    const rowErrors: RowError[] = []
    const err = (key: FieldKey, reason: string) =>
      rowErrors.push({ row: r.row, item_code: code, column: COLUMNS[key], reason })
    const supplied = (key: FieldKey) => (r.v[key] ?? '') !== ''

    if (isNew) {
      for (const key of MANDATORY_FOR_NEW) {
        if (!supplied(key)) err(key, `${COLUMNS[key]} is required to create a new Item.`)
      }
    }

    // Lookups
    let typeId: string | null | undefined
    if (supplied('item_type')) {
      const m = byName(types, r.v.item_type!, 'name')
      if (!m) err('item_type', `"${r.v.item_type}" is not a valid Item Type.`)
      else typeId = m.id
    }
    let uomRow: any
    if (supplied('uom')) {
      uomRow = byName(uoms, r.v.uom!, 'abbreviation', 'name')
      if (!uomRow) err('uom', `"${r.v.uom}" is not a valid UOM.`)
    }
    let fulfId: string | undefined
    if (supplied('fulfillment')) {
      const m = byName(fulfs, r.v.fulfillment!, 'name')
      if (!m) err('fulfillment', `"${r.v.fulfillment}" is not a valid Preferred Fulfillment Method.`)
      else fulfId = m.id
    }
    let catId: string | undefined
    if (supplied('category')) {
      const m = byName(cats, r.v.category!, 'name')
      if (!m) err('category', `"${r.v.category}" is not a valid Category.`)
      else catId = m.id
    }
    let locId: string | undefined
    if (supplied('store_location')) {
      const m = byName(locs, r.v.store_location!, 'name')
      if (!m) err('store_location', `"${r.v.store_location}" is not a valid Store Location.`)
      else locId = m.id
    }

    let qcRequired: boolean | undefined
    if (supplied('qc_required')) {
      const t = r.v.qc_required!.toLowerCase()
      if (t === 'yes') qcRequired = true
      else if (t === 'no') qcRequired = false
      else err('qc_required', 'QC Required must be Yes or No.')
    }

    // Numbers
    const levelInput: Partial<Record<'min_level' | 'reorder_level' | 'max_level', number>> = {}
    for (const key of ['min_level', 'reorder_level', 'max_level'] as const) {
      if (!supplied(key)) continue
      const n = parseNumber(r.v[key]!)
      if (n === null) err(key, `${COLUMNS[key]} must be a number.`)
      else levelInput[key] = n
    }

    let leadTime: number | undefined
    if (supplied('lead_time')) {
      const n = parseNumber(r.v.lead_time!)
      if (n === null || n < 0 || !Number.isInteger(n)) err('lead_time', 'Lead Time in Days must be a whole number of zero or more.')
      else leadTime = n
    }

    let sellingRate: number | undefined
    if (supplied('selling_rate')) {
      const n = parseNumber(r.v.selling_rate!)
      if (n === null || n < 0) err('selling_rate', 'Default Selling Rate must be zero or a positive number.')
      else sellingRate = n
    }

    let gst: number | undefined
    if (supplied('gst')) {
      const t = r.v.gst!
      if (!/^\d+(\.\d{1,2})?$/.test(t) || Number(t) > 100) {
        err('gst', 'Default GST Percentage must be between 0 and 100 with at most 2 decimal places.')
      } else gst = Number(t)
    }

    // Effective values for level validation (supplied cell, otherwise saved value)
    const effUom = uomRow ?? (existing ? uoms.find(u => u.id === existing.uom_id) : undefined)
    const rule = getQtyRuleForUom(effUom?.abbreviation, effUom?.name)
    for (const key of ['min_level', 'reorder_level', 'max_level'] as const) {
      const n = levelInput[key]
      if (n === undefined) continue
      const msg = validateLevelValue(n, rule, COLUMNS[key])
      if (msg) err(key, msg)
    }

    const anyLevelSupplied = levelInput.min_level !== undefined || levelInput.reorder_level !== undefined || levelInput.max_level !== undefined
    if (anyLevelSupplied && rowErrors.length === 0) {
      const min = levelInput.min_level ?? (existing ? Number(existing.min_level) || 0 : 0)
      const reorder = levelInput.reorder_level ?? (existing ? Number(existing.reorder_level) || 0 : 0)
      const max = levelInput.max_level ?? (existing ? Number(existing.max_level) || 0 : 0)
      const msg = validatePlanningLevels(min, reorder, max)
      if (msg) err(msg.startsWith('Minimum') ? 'min_level' : 'reorder_level', msg)
    }

    if (rowErrors.length > 0) {
      errors.push(...rowErrors)
      continue
    }

    if (isNew) {
      newPlans.push({
        row: r.row,
        summary: { row: r.row, item_code: code, item_name: r.v.item_name!, item_type: r.v.item_type! },
        payload: {
          item_code: code,
          item_name: r.v.item_name!,
          item_type_id: typeId ?? null,
          category_id: catId ?? null,
          uom_id: uomRow?.id ?? null,
          level: 1,
          current_stock: 0,
          reserved_stock: 0,
          available_stock: 0,
          min_level: levelInput.min_level ?? 0,
          reorder_level: levelInput.reorder_level ?? 0,
          max_level: levelInput.max_level ?? 0,
          safety_stock: 0,
          lead_time: leadTime ?? null,
          lead_time_unit: 'days',
          fulfillment_method_id: fulfId ?? null,
          store_location_id: locId ?? null,
          rack_bin: supplied('rack_bin') ? r.v.rack_bin : null,
          qc_status: 'not_required',
          status: 'active',
          unit_price: 0,
          moc_material_grade: supplied('moc') ? r.v.moc : null,
          qc_required: qcRequired ?? null,
          hsn_code: supplied('hsn') ? r.v.hsn : null,
          selling_rate: sellingRate ?? null,
          cgst_rate: null,
          sgst_rate: null,
          igst_rate: gst ?? null,
          created_by: user.id,
        },
      })
      continue
    }

    // Existing Item: only supplied cells are applied; status and Item Code are never touched.
    const payload: Record<string, any> = {}
    const changed: string[] = []
    const set = (key: FieldKey, column: string, value: any) => {
      if (existing[column] !== value && !(existing[column] == null && value == null)) {
        const same = typeof value === 'number' && existing[column] !== null && Number(existing[column]) === value
        if (!same) {
          payload[column] = value
          changed.push(COLUMNS[key])
        }
      }
    }
    if (supplied('item_name')) set('item_name', 'item_name', r.v.item_name)
    if (typeId !== undefined) set('item_type', 'item_type_id', typeId)
    if (uomRow) {
      if (uomRow.id !== existing.uom_id) {
        uomChangeCandidates.push({ row: r.row, code, id: existing.id, current_stock: existing.current_stock })
        payload.uom_id = uomRow.id
        changed.push(COLUMNS.uom)
      }
    }
    if (levelInput.min_level !== undefined) set('min_level', 'min_level', levelInput.min_level)
    if (levelInput.reorder_level !== undefined) set('reorder_level', 'reorder_level', levelInput.reorder_level)
    if (levelInput.max_level !== undefined) set('max_level', 'max_level', levelInput.max_level)
    if (fulfId !== undefined) set('fulfillment', 'fulfillment_method_id', fulfId)
    if (qcRequired !== undefined) set('qc_required', 'qc_required', qcRequired)
    if (catId !== undefined) set('category', 'category_id', catId)
    if (supplied('moc')) set('moc', 'moc_material_grade', r.v.moc)
    if (leadTime !== undefined) {
      set('lead_time', 'lead_time', leadTime)
      if (payload.lead_time !== undefined) payload.lead_time_unit = 'days'
    }
    if (locId !== undefined) set('store_location', 'store_location_id', locId)
    if (supplied('rack_bin')) set('rack_bin', 'rack_bin', r.v.rack_bin)
    if (supplied('hsn')) set('hsn', 'hsn_code', r.v.hsn)
    if (sellingRate !== undefined) set('selling_rate', 'selling_rate', sellingRate)
    if (gst !== undefined && savedGst(existing) !== gst) {
      payload.igst_rate = gst
      payload.cgst_rate = null
      payload.sgst_rate = null
      changed.push(COLUMNS.gst)
    }

    const before: Record<string, any> = {}
    for (const k of Object.keys(payload)) before[k] = existing[k] ?? null
    if (Object.keys(payload).length > 0) payload.updated_at = new Date().toISOString()

    updatePlans.push({
      row: r.row,
      id: existing.id,
      payload,
      before,
      summary: { row: r.row, item_code: existing.item_code, item_name: existing.item_name, changed },
    })
  }

  // UOM lock (BOM or posted stock transaction), same rule as Edit Item
  if (uomChangeCandidates.length > 0) {
    const locked = await findUomLockedItems(
      service,
      uomChangeCandidates.map(c => ({ id: c.id, current_stock: c.current_stock })),
    )
    for (const c of uomChangeCandidates) {
      if (locked.has(c.id)) {
        errors.push({ row: c.row, item_code: c.code, column: COLUMNS.uom, reason: UOM_LOCK_MESSAGE })
      }
    }
  }

  errors.sort((a, b) => a.row - b.row)

  if (errors.length > 0) {
    return NextResponse.json(
      {
        error: 'The file has errors. No Items were created or updated.',
        errors,
        new_items: [],
        updates: [],
      },
      { status: 400 },
    )
  }

  const newItems = newPlans.map(p => p.summary)
  const updates = updatePlans.map(p => p.summary)

  if (mode === 'preview') {
    return NextResponse.json({ errors: [], new_items: newItems, updates })
  }

  // ── Apply (all or nothing) ─────────────────────────────────────────────────
  let insertedIds: string[] = []
  const updatedDone: UpdatePlan[] = []
  const rollback = async () => {
    for (const u of updatedDone.reverse()) {
      await service.from('inventory_items').update(u.before).eq('id', u.id)
    }
    if (insertedIds.length > 0) {
      await service.from('inventory_items').delete().in('id', insertedIds)
    }
  }

  if (newPlans.length > 0) {
    const { data, error } = await service
      .from('inventory_items')
      .insert(newPlans.map(p => p.payload))
      .select('id')
    if (error) {
      const msg = error.code === '23505' ? 'An Item Code in the file already exists. No Items were created or updated.' : `${error.message} No Items were created or updated.`
      return NextResponse.json({ error: msg, errors: [], new_items: [], updates: [] }, { status: error.code === '23505' ? 409 : 500 })
    }
    insertedIds = (data ?? []).map((d: any) => d.id)
  }

  for (const u of updatePlans) {
    if (Object.keys(u.payload).length === 0) continue
    const { error } = await service.from('inventory_items').update(u.payload).eq('id', u.id)
    if (error) {
      await rollback()
      return NextResponse.json(
        { error: `Row ${u.row} could not be saved (${error.message}). All changes were reverted.`, errors: [], new_items: [], updates: [] },
        { status: 500 },
      )
    }
    updatedDone.push(u)
  }

  return NextResponse.json({
    errors: [],
    created: newPlans.length,
    updated: updatePlans.filter(u => Object.keys(u.payload).length > 0).length,
    unchanged: updatePlans.filter(u => Object.keys(u.payload).length === 0).length,
    new_items: newItems,
    updates,
  })
}
