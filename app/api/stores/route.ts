import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { requireStoresAccess } from '@/lib/stores/access'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/stores — live stock levels + recent transactions
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const view   = searchParams.get('view')   ?? 'stock'    // 'stock' | 'transactions'
  const search = searchParams.get('search') ?? ''
  const page   = Math.max(1, parseInt(searchParams.get('page') ?? '1'))
  const pageSize = Math.min(100, parseInt(searchParams.get('page_size') ?? '30'))

  const service = getServiceClient()
  const denied = await requireStoresAccess(service, user.id)
  if (denied) return denied

  if (view === 'transactions') {
    // Recent stock movements from stores_transactions
    let q = service
      .from('stores_transactions')
      .select('*', { count: 'exact' })
      .order('transaction_date', { ascending: false })
      .order('created_at', { ascending: false })
      .range((page - 1) * pageSize, page * pageSize - 1)

    if (search) q = q.or(
      `item_code.ilike.%${search}%,item_name.ilike.%${search}%,source_reference_no.ilike.%${search}%,wo_number.ilike.%${search}%`
    )

    const { data: txns, error, count } = await q
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ transactions: txns ?? [], total: count ?? 0, page, pageSize })
  }

  // Default: stock levels from inventory_items
  // Note: the underlying table uses category_id/min_level/max_level — mapped
  // below to item_category/min_stock/max_stock for the existing UI contract.
  let q = service
    .from('inventory_items')
    .select('id,item_code,item_name,category_id,uom_id,current_stock,min_level,max_level,store_location_id,created_at', { count: 'exact' })
    .order('item_code', { ascending: true })
    .range((page - 1) * pageSize, page * pageSize - 1)

  if (search) q = q.or(`item_code.ilike.%${search}%,item_name.ilike.%${search}%`)

  const { data: items, error, count } = await q
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Fetch UOMs and categories for display
  const uomIds = [...new Set((items ?? []).map((i: Record<string, unknown>) => i.uom_id).filter(Boolean))]
  let uomMap: Record<string, string> = {}
  if (uomIds.length > 0) {
    const { data: uoms } = await service
      .from('inventory_uoms')
      .select('id,abbreviation')
      .in('id', uomIds as string[])
    for (const u of uoms ?? []) uomMap[(u as Record<string, string>).id] = (u as Record<string, string>).abbreviation
  }

  const categoryIds = [...new Set((items ?? []).map((i: Record<string, unknown>) => i.category_id).filter(Boolean))]
  let categoryMap: Record<string, string> = {}
  if (categoryIds.length > 0) {
    const { data: categories } = await service
      .from('inventory_categories')
      .select('id,name')
      .in('id', categoryIds as string[])
    for (const c of categories ?? []) categoryMap[(c as Record<string, string>).id] = (c as Record<string, string>).name
  }

  const enriched = (items ?? []).map((item: Record<string, unknown>) => {
    const minStock = Number(item.min_level) || 0
    const maxStock = Number(item.max_level) || 0
    return {
      ...item,
      item_category: categoryMap[item.category_id as string] ?? null,
      min_stock: minStock,
      max_stock: maxStock,
      uom: uomMap[item.uom_id as string] ?? '',
      stock_status:
        Number(item.current_stock) <= 0        ? 'Out of Stock' :
        Number(item.current_stock) <= minStock  ? 'Below Min'   :
        maxStock > 0 && Number(item.current_stock) >= maxStock ? 'Above Max' : 'Normal',
    }
  })

  const kpis = {
    total_items:    count ?? 0,
    out_of_stock:   enriched.filter(i => i.stock_status === 'Out of Stock').length,
    below_min:      enriched.filter(i => i.stock_status === 'Below Min').length,
    normal:         enriched.filter(i => i.stock_status === 'Normal').length,
  }

  return NextResponse.json({ items: enriched, total: count ?? 0, page, pageSize, kpis })
}

// POST /api/stores — manual stock adjustment (creates a stores_transaction + updates inventory_items)
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const {
    inventory_item_id, item_code, item_name, uom,
    qty_change, transaction_type, source_type, source_id, source_reference_no,
    work_order_id, wo_number, store_location, batch_no, heat_no, remarks, transaction_date,
  } = body

  if (!inventory_item_id || qty_change === undefined)
    return NextResponse.json({ error: 'inventory_item_id and qty_change are required' }, { status: 400 })

  const service = getServiceClient()
  const denied = await requireStoresAccess(service, user.id)
  if (denied) return denied

  // Fetch current stock
  const { data: item, error: fetchErr } = await service
    .from('inventory_items')
    .select('current_stock')
    .eq('id', inventory_item_id)
    .single()

  if (fetchErr || !item) return NextResponse.json({ error: 'Item not found' }, { status: 404 })

  const stockBefore = Number(item.current_stock) || 0
  const stockAfter  = Math.max(0, stockBefore + Number(qty_change))

  // Insert transaction ledger entry
  const { data: txn, error: txnErr } = await service
    .from('stores_transactions')
    .insert({
      transaction_type:    transaction_type    || 'Manual',
      inventory_item_id,
      item_code,
      item_name,
      uom,
      qty_change:          Number(qty_change),
      stock_before:        stockBefore,
      stock_after:         stockAfter,
      source_type:         source_type         || 'Manual',
      source_id:           source_id           || null,
      source_reference_no: source_reference_no || null,
      work_order_id:       work_order_id        || null,
      wo_number:           wo_number           || null,
      store_location:      store_location       || 'RM Stores',
      batch_no:            batch_no             || null,
      heat_no:             heat_no             || null,
      remarks,
      transaction_date:    transaction_date    || new Date().toISOString().split('T')[0],
      created_by:          user.id,
    })
    .select()
    .single()

  if (txnErr) return NextResponse.json({ error: txnErr.message }, { status: 500 })

  // Update inventory_items.current_stock
  await service
    .from('inventory_items')
    .update({ current_stock: stockAfter })
    .eq('id', inventory_item_id)

  return NextResponse.json({ transaction: txn, stock_before: stockBefore, stock_after: stockAfter }, { status: 201 })
}
