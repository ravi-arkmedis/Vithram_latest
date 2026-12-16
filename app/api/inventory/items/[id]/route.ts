import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { validatePlanningLevels } from '@/lib/inventory/item-rules'
import { findUomLockedItems, UOM_LOCK_MESSAGE } from '@/lib/inventory/uom-lock'
import { computeStockDisplay } from '@/lib/inventory/stock-display'
import { classifyStockLevel, stockLevelNumber } from '@/lib/inventory/stock-level-status'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

function toRate(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? n : null
}

// GET /api/inventory/items/[id]
// [id] can be either the item's real UUID, or a slug built from item_code:
// lowercased + dashes removed, e.g. "RM-001" -> "rm001"
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id: slug } = await params
  const service = getServiceClient()

  // Fetch all items and match by id or slug (can't do regex on DB easily without RPC)
  const { data, error } = await service
    .from('inventory_items')
    .select(`
      *,
      id,
      item_code,
      item_name,
      item_type_id,
      category_id,
      uom_id,
      level,
      parent_id,
      status,
      current_stock,
      reserved_stock,
      available_stock,
      min_level,
      max_level,
      reorder_level,
      safety_stock,
      lead_time,
      lead_time_unit,
      fulfillment_method_id,
      store_location_id,
      unit_price,
      supplier,
      rack_bin,
      heat_batch_no,
      qc_status,
      moc_material_grade,
      qc_required,
      created_at,
      updated_at,
      inventory_item_types       ( id, name ),
      inventory_categories       ( id, name ),
      inventory_uoms             ( id, name, abbreviation ),
      inventory_fulfillment_methods ( id, name ),
      inventory_store_locations  ( id, name )
    `)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Match by real id first, then fall back to the item_code-derived slug
  const row = (data ?? []).find((r: any) => r.id === slug)
    ?? (data ?? []).find((r: any) => r.item_code.toLowerCase().replace(/-/g, '') === slug)

  if (!row) return NextResponse.json({ error: 'Item not found' }, { status: 404 })

  // Also fetch children
  const { data: children } = await service
    .from('inventory_items')
    .select(`
      id, item_code, item_name, level,
      current_stock, reserved_stock, available_stock,
      min_level, max_level, reorder_level, unit_price,
      status,
      inventory_item_types ( id, name ),
      inventory_uoms ( id, name, abbreviation )
    `)
    .eq('parent_id', row.id)
    .order('item_code', { ascending: true })

  const cur     = Number(row.current_stock)
  const minLvl  = Number(row.min_level)
  const reorder = Number(row.reorder_level)
  const maxLvl  = Number(row.max_level)

  const stock_display = computeStockDisplay(row)
  const item_status = classifyStockLevel(
    stock_display.available,
    stockLevelNumber(row.min_level),
    stockLevelNumber(row.reorder_level),
    stockLevelNumber(row.max_level),
  )

  const lockMap = await findUomLockedItems(service, [{ id: row.id, current_stock: row.current_stock }])
  const uomLockReason = lockMap.get(row.id) ?? null

  const item = {
    ...row,
    stock_display,
    uom_locked: uomLockReason !== null,
    uom_lock_reason: uomLockReason,
    item_status,
    suggested_qty: Math.max(0, reorder - cur),
    est_value: Math.round(cur * Number(row.unit_price ?? 0) * 100) / 100,
    item_type_name:      (row as any).inventory_item_types?.name        ?? null,
    category_name:       (row as any).inventory_categories?.name        ?? null,
    uom_abbr:            (row as any).inventory_uoms?.abbreviation      ?? (row as any).inventory_uoms?.name ?? null,
    uom_name:            (row as any).inventory_uoms?.name              ?? null,
    fulfillment_name:    (row as any).inventory_fulfillment_methods?.name ?? null,
    store_location_name: (row as any).inventory_store_locations?.name   ?? null,
    children: (children ?? []).map((c: any) => ({
      ...c,
      item_type_name: c.inventory_item_types?.name ?? null,
      uom_abbr: c.inventory_uoms?.abbreviation ?? c.inventory_uoms?.name ?? null,
    })),
  }

  return NextResponse.json({ item })
}

// PATCH /api/inventory/items/[id]
// [id] can be either the item's real UUID, or a slug built from item_code.
// Updates an existing inventory item (used by the Edit Item form).
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id: slug } = await params
  const service = getServiceClient()

  // Resolve the slug/id to a real row id first (same matching rules as GET)
  const { data: rows, error: lookupError } = await service
    .from('inventory_items')
    .select('id, item_code, status, uom_id, current_stock')

  if (lookupError) return NextResponse.json({ error: lookupError.message }, { status: 500 })

  const match = (rows ?? []).find((r: any) => r.id === slug)
    ?? (rows ?? []).find((r: any) => r.item_code.toLowerCase().replace(/-/g, '') === slug)

  if (!match) return NextResponse.json({ error: 'Item not found' }, { status: 404 })

  const body = await request.json()

  const {
    item_code,
    item_name,
    item_type_id,
    category_id,
    uom_id,
    min_level,
    max_level,
    reorder_level,
    lead_time,
    lead_time_unit,
    fulfillment_method_id,
    store_location_id,
    rack_bin,
    status,
    unit_price,
    supplier,
    moc_material_grade,
    qc_required,
    hsn_code,
    selling_rate,
    cgst_rate,
    sgst_rate,
    igst_rate,
  } = body

  if (!item_code?.trim()) {
    return NextResponse.json({ error: 'Item Code is required.' }, { status: 400 })
  }
  if (!item_name?.trim()) {
    return NextResponse.json({ error: 'Item Name is required.' }, { status: 400 })
  }

  // Status changes need a reason, a dependency check and an audit record, so they are only
  // accepted through POST /api/inventory/items/[id]/status. Here the saved status is kept.
  const requestedStatus = String(status ?? '').trim().toLowerCase()
  const savedStatus = String((match as any).status ?? '').trim().toLowerCase()
  if (requestedStatus && requestedStatus !== savedStatus) {
    return NextResponse.json(
      { error: 'Status can only be changed with a reason through the Active/Inactive status change.' },
      { status: 400 },
    )
  }

  const levelError = validatePlanningLevels(
    parseFloat(min_level) || 0,
    parseFloat(reorder_level) || 0,
    parseFloat(max_level) || 0,
  )
  if (levelError) return NextResponse.json({ error: levelError }, { status: 400 })

  const savedUom = (match as any).uom_id ?? null
  const requestedUom = uom_id || null
  if (requestedUom !== savedUom) {
    const locked = await findUomLockedItems(service, [{ id: match.id, current_stock: (match as any).current_stock }])
    if (locked.has(match.id)) {
      return NextResponse.json({ error: UOM_LOCK_MESSAGE }, { status: 400 })
    }
  }

  const { data, error } = await service
    .from('inventory_items')
    .update({
      item_code:             item_code.trim(),
      item_name:             item_name.trim(),
      item_type_id:          item_type_id          || null,
      category_id:           category_id           || null,
      uom_id:                uom_id                || null,
      min_level:             parseFloat(min_level)     || 0,
      max_level:             parseFloat(max_level)     || 0,
      reorder_level:         parseFloat(reorder_level) || 0,
      lead_time:             lead_time !== null && lead_time !== undefined && lead_time !== '' && Number.isFinite(parseInt(lead_time)) ? parseInt(lead_time) : null,
      lead_time_unit:        'days',
      fulfillment_method_id: fulfillment_method_id || null,
      store_location_id:     store_location_id     || null,
      rack_bin:              rack_bin?.trim()       || null,
      unit_price:            parseFloat(unit_price) || 0,
      supplier:              supplier?.trim()       || null,
      moc_material_grade:    moc_material_grade?.trim() || null,
      qc_required:           typeof qc_required === 'boolean' ? qc_required : null,
      hsn_code:              typeof hsn_code === 'string' ? (hsn_code.trim() || null) : null,
      selling_rate:          toRate(selling_rate),
      cgst_rate:             toRate(cgst_rate),
      sgst_rate:             toRate(sgst_rate),
      igst_rate:             toRate(igst_rate),
      updated_at:            new Date().toISOString(),
    })
    .eq('id', match.id)
    .select()
    .single()

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json({ error: 'Item Code already exists.' }, { status: 409 })
    }
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ item: data })
}
