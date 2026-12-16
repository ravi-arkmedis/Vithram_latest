import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { findPriorStockActivity } from '@/lib/inventory/stock-guards'
import { isInactiveLike, validatePlanningLevels } from '@/lib/inventory/item-rules'
import { loadStageData, stageTotalsForItem } from '@/lib/inventory/receipt-stages'
import { computeStockDisplay } from '@/lib/inventory/stock-display'
import { loadWipByItem } from '@/lib/inventory/wip'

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

// ─── GET /api/inventory/items ─────────────────────────────────────────────────
// Returns all inventory items (flat list) with joined lookup names, computed
// item_status and suggested_qty, plus aggregate stats computed over all items.
// Query params (all optional, all server-side):
//   search          – ilike on item_code OR item_name
//   item_type_id    – exact match
//   category_id     – exact match
//   store_location_id – exact match
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const search            = searchParams.get('search')?.trim()            ?? ''
  const item_type_id      = searchParams.get('item_type_id')?.trim()      ?? ''
  const category_id       = searchParams.get('category_id')?.trim()       ?? ''
  const store_location_id = searchParams.get('store_location_id')?.trim() ?? ''
  // status: 'active' | 'inactive' | 'all'. When omitted (item pickers, other screens) inactive
  // items are left out so they cannot be chosen for new BOM lines or transactions.
  const statusParam       = searchParams.get('status')?.trim().toLowerCase() ?? ''
  const sortRecent        = searchParams.get('sort') === 'recent'
  const allPages          = searchParams.get('all_pages') === '1' // Min Max: search all items, not just API page 1

  const service = getServiceClient()

  // ── 1. Stats query — always over the FULL item set (no filters) ──────────
  const { data: statsRaw } = await service
    .from('inventory_items')
    .select('current_stock, min_level, status')

  // Inactive items are not part of the replenishment counts.
  const stats = (() => {
    if (!statsRaw) return { below_min_count: 0, critical_count: 0 }
    let below_min_count = 0

    for (const r of statsRaw) {
      if (isInactiveLike(r.status)) continue
      if (Number(r.current_stock) < Number(r.min_level)) below_min_count++
    }

    return {
      below_min_count,
      critical_count: below_min_count,   // same metric for now
    }
  })()

  // ── 2. Items query — with optional filters ────────────────────────────────
  let query = service
    .from('inventory_items')
    .select(`
      id,
      item_code,
      item_name,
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
      unit_price,
      hsn_code,
      selling_rate,
      cgst_rate,
      sgst_rate,
      igst_rate,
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

  // Status is applied after the query so legacy Discontinued / Obsolete rows count as Inactive.

  if (search) {
    query = query.or(`item_code.ilike.%${search}%,item_name.ilike.%${search}%`)
  }
  if (item_type_id) {
    query = query.eq('item_type_id', item_type_id)
  }
  if (category_id) {
    query = query.eq('category_id', category_id)
  }
  if (store_location_id) {
    query = query.eq('store_location_id', store_location_id)
  }

  const orderedQuery = query
    .order('level',     { ascending: true })
    .order('item_code', { ascending: true })
    .order('id', { ascending: true })
  // Supabase/PostgREST limits a single result page (typically 1000).  Min Max
  // needs the entire item set before applying its combined filters/search.
  const data: any[] = []
  if (allPages) {
    const pageSize = 500
    for (let offset = 0; ; offset += pageSize) {
      const result = await orderedQuery.range(offset, offset + pageSize - 1)
      if (result.error) return NextResponse.json({ error: result.error.message }, { status: 500 })
      data.push(...(result.data ?? []))
      if ((result.data ?? []).length < pageSize) break
    }
  } else {
    const result = await orderedQuery
    if (result.error) return NextResponse.json({ error: result.error.message }, { status: 500 })
    data.push(...(result.data ?? []))
  }

  const statusRows = (data ?? []).filter((row: any) => {
    const inactive = isInactiveLike(row.status)
    if (statusParam === 'active') return !inactive && String(row.status ?? '').trim().toLowerCase() === 'active'
    if (statusParam === 'inactive') return inactive
    if (statusParam === 'all') return true
    return !inactive
  })

  // ── 3. Enrich each row with computed fields ───────────────────────────────
  const items = statusRows.map((row: any) => {
    const cur     = Number(row.current_stock)
    const minLvl  = Number(row.min_level)
    const reorder = Number(row.reorder_level)
    const maxLvl  = Number(row.max_level)

    let item_status: string
    if (cur < minLvl)                                item_status = 'below_min'
    else if (cur < reorder)                          item_status = 'below_reorder'
    else if (maxLvl > 0 && cur > maxLvl)             item_status = 'over_stock'
    else                                             item_status = 'adequate'

    const suggested_qty = Math.max(0, reorder - cur)
    const est_value     = cur * Number(row.unit_price ?? 0)

    return {
      ...row,
      stock_display: computeStockDisplay(row),
      item_status,
      suggested_qty:    Math.round(suggested_qty * 1000) / 1000,
      est_value:        Math.round(est_value * 100)      / 100,
      // Flatten joined names for convenience
      item_type_name:      row.inventory_item_types?.name        ?? null,
      category_name:       row.inventory_categories?.name        ?? null,
      uom_abbr:            row.inventory_uoms?.abbreviation      ?? row.inventory_uoms?.name ?? null,
      uom_name:            row.inventory_uoms?.name              ?? null,
      fulfillment_name:    row.inventory_fulfillment_methods?.name ?? null,
      store_location_name: row.inventory_store_locations?.name   ?? null,
    }
  })

  if (sortRecent) {
    const stamp = (r: any) => new Date(r.updated_at ?? r.created_at ?? 0).getTime()
    items.sort((a: any, b: any) => stamp(b) - stamp(a))
  }

  // Opening Stock is offered only while an Item has no prior stock activity (same rule the
  // opening-stock endpoint enforces). Looked up in chunks to keep request URLs short.
  const priorActivity = new Map<string, unknown>()
  for (let i = 0; i < items.length; i += 100) {
    const chunk = items.slice(i, i + 100).map((r: any) => ({ id: r.id as string, current_stock: r.current_stock }))
    const found = await findPriorStockActivity(service, chunk)
    found.forEach((v, k) => priorActivity.set(k, v))
  }
  for (const it of items as any[]) {
    it.opening_stock_eligible = !priorActivity.has(it.id)
  }

  // Receipt-stage quantities (read-only, derived from saved PO / GRN / QC records). If they
  // cannot be loaded the fields stay null so the list shows a dash instead of a false zero.
  let stageError = false
  let joStageError = false
  try {
    const stageData = await loadStageData(service)
    joStageError = stageData.joError !== null
    for (const it of items as any[]) {
      Object.assign(it, stageTotalsForItem(stageData, it.item_code))
      // Job Order returns could not be read: Pending QC / Ready for Stores would be incomplete, so show a dash.
      if (joStageError) {
        it.pending_qc_qty = null
        it.ready_for_stores_qty = null
      }
    }
  } catch (e) {
    stageError = true
    for (const it of items as any[]) {
      it.on_order_qty = null
      it.pending_qc_qty = null
      it.ready_for_stores_qty = null
    }
  }

  // Work In Progress (read-only, derived from saved Work Order / Job Order / GRN / QC records). A failed
  // read leaves wip_qty null so the list shows a dash, never a false zero.
  let wipError = false
  try {
    const wipByItem = await loadWipByItem(service)
    for (const it of items as any[]) {
      it.wip_qty = wipByItem.get(it.id)?.total ?? 0
    }
  } catch (e) {
    wipError = true
    for (const it of items as any[]) {
      it.wip_qty = null
    }
  }

  return NextResponse.json({ items, stats, stage_error: stageError, jo_stage_error: joStageError, wip_error: wipError })
}

// ─── POST /api/inventory/items — creates a new inventory item ─────────────────
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()

  const {
    item_code,
    item_name,
    item_type_id,
    category_id,
    uom_id,
    parent_id,
    level,
    current_stock,
    reserved_stock,
    min_level,
    max_level,
    reorder_level,
    safety_stock,
    lead_time,
    lead_time_unit,
    fulfillment_method_id,
    store_location_id,
    rack_bin,
    heat_batch_no,
    qc_status,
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

  const levelError = validatePlanningLevels(
    parseFloat(min_level) || 0,
    parseFloat(reorder_level) || 0,
    parseFloat(max_level) || 0,
  )
  if (levelError) return NextResponse.json({ error: levelError }, { status: 400 })

  const cur       = parseFloat(current_stock)  || 0
  const res       = parseFloat(reserved_stock) || 0
  const available = Math.max(0, cur - res)

  const service = getServiceClient()
  const { data, error } = await service
    .from('inventory_items')
    .insert({
      item_code:             item_code.trim(),
      item_name:             item_name.trim(),
      item_type_id:          item_type_id          || null,
      category_id:           category_id           || null,
      uom_id:                uom_id                || null,
      parent_id:             parent_id             || null,
      level:                 level                 ?? 1,
      current_stock:         cur,
      reserved_stock:        res,
      available_stock:       available,
      min_level:             parseFloat(min_level)     || 0,
      max_level:             parseFloat(max_level)     || 0,
      reorder_level:         parseFloat(reorder_level) || 0,
      safety_stock:          parseFloat(safety_stock)  || 0,
      lead_time:             lead_time !== null && lead_time !== undefined && lead_time !== '' && Number.isFinite(parseInt(lead_time)) ? parseInt(lead_time) : null,
      lead_time_unit:        'days',
      fulfillment_method_id: fulfillment_method_id || null,
      store_location_id:     store_location_id     || null,
      rack_bin:              rack_bin?.trim()       || null,
      heat_batch_no:         heat_batch_no?.trim()  || null,
      qc_status:             qc_status             || 'not_required',
      status:                status                || 'active',
      unit_price:            parseFloat(unit_price) || 0,
      supplier:              supplier?.trim()       || null,
      moc_material_grade:    moc_material_grade?.trim() || null,
      qc_required:           typeof qc_required === 'boolean' ? qc_required : null,
      hsn_code:              typeof hsn_code === 'string' ? (hsn_code.trim() || null) : null,
      selling_rate:          toRate(selling_rate),
      cgst_rate:             toRate(cgst_rate),
      sgst_rate:             toRate(sgst_rate),
      igst_rate:             toRate(igst_rate),
      created_by:            user.id,
    })
    .select()
    .single()

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json({ error: 'Item Code already exists.' }, { status: 409 })
    }
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ item: data }, { status: 201 })
}
