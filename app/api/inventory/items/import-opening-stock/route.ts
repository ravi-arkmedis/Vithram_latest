import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import {
  getUomDecimals,
  validateQuantity,
  validateAsOnDate,
  isValidIsoDate,
  roundStock,
  OPENING_ALREADY_POSTED_MESSAGE,
  OPENING_NOT_FIRST_MESSAGE,
} from '@/lib/inventory/stock-rules'
import { findPriorStockActivity } from '@/lib/inventory/stock-guards'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

interface ImportRow {
  row: number
  item_code?: string
  opening_quantity?: string | number
  store_location?: string
  comment?: string
}

// POST /api/inventory/items/import-opening-stock
// Body: { as_on_date: string, rows: ImportRow[] }
// Validates the entire file before posting anything. If any row is invalid,
// returns 400 with the list of affected rows/reasons and does NOT post any
// transaction. If every row is valid, creates one opening_stock transaction
// per row (all sharing the same import_reference batch id) and updates each
// item's current_stock.
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { as_on_date, rows } = body as { as_on_date: string; rows: ImportRow[] }

  if (!isValidIsoDate(as_on_date)) {
    return NextResponse.json({ error: 'As On Date is required and must be a valid date.' }, { status: 400 })
  }
  if (!Array.isArray(rows) || rows.length === 0) {
    return NextResponse.json({ error: 'No rows found in the uploaded file.' }, { status: 400 })
  }

  const service = getServiceClient()

  const [{ data: items, error: itemsError }, { data: locations, error: locError }] = await Promise.all([
    service.from('inventory_items').select('id, item_code, current_stock, reserved_stock, created_at, inventory_uoms ( abbreviation, name )'),
    service.from('inventory_store_locations').select('id, name'),
  ])

  if (itemsError) return NextResponse.json({ error: itemsError.message }, { status: 500 })
  if (locError) return NextResponse.json({ error: locError.message }, { status: 500 })

  const priorActivity = await findPriorStockActivity(service, items ?? [])

  const itemByCode = new Map((items ?? []).map((i: any) => [i.item_code.trim().toLowerCase(), i]))
  const locationByName = new Map((locations ?? []).map((l: any) => [l.name.trim().toLowerCase(), l]))

  // ── Validate every row before posting anything ─────────────────────────
  const errors: { row: number; item_code?: string; reason: string }[] = []
  const seenKeys = new Set<string>()
  const seenItems = new Set<string>()
  const resolvedRows: {
    row: number
    item: any
    quantity: number
    store_location_id: string | null
    comment: string | null
  }[] = []

  rows.forEach((r) => {
    const itemCode = r.item_code?.toString().trim() ?? ''
    if (!itemCode) {
      errors.push({ row: r.row, reason: 'Item Code is required.' })
      return
    }

    const item = itemByCode.get(itemCode.toLowerCase())
    if (!item) {
      errors.push({ row: r.row, item_code: itemCode, reason: 'Item Code does not match an existing item.' })
      return
    }

    const prior = priorActivity.get(item.id)
    if (prior === 'opening_posted') {
      errors.push({ row: r.row, item_code: itemCode, reason: OPENING_ALREADY_POSTED_MESSAGE })
      return
    }
    if (prior === 'other_transaction') {
      errors.push({ row: r.row, item_code: itemCode, reason: OPENING_NOT_FIRST_MESSAGE })
      return
    }

    const dateCheck = validateAsOnDate(as_on_date, item.created_at)
    if (!dateCheck.ok) {
      errors.push({ row: r.row, item_code: itemCode, reason: dateCheck.error })
      return
    }

    const uom = item.inventory_uoms
    const decimals = getUomDecimals(uom?.abbreviation, uom?.name)
    const qtyCheck = validateQuantity(r.opening_quantity, decimals, 'Opening Quantity', uom?.abbreviation ?? uom?.name)
    if (!qtyCheck.ok) {
      errors.push({ row: r.row, item_code: itemCode, reason: qtyCheck.error })
      return
    }
    const qty = qtyCheck.value

    let store_location_id: string | null = null
    const locationName = r.store_location?.toString().trim() ?? ''
    if (locationName) {
      const loc = locationByName.get(locationName.toLowerCase())
      if (!loc) {
        errors.push({ row: r.row, item_code: itemCode, reason: `Store/Location "${locationName}" was not recognized.` })
        return
      }
      store_location_id = (loc as any).id
    }

    const dupKey = `${itemCode.toLowerCase()}::${(store_location_id ?? '').toLowerCase()}`
    if (seenKeys.has(dupKey)) {
      errors.push({ row: r.row, item_code: itemCode, reason: 'Duplicate Item Code / Store-Location combination in this file.' })
      return
    }
    seenKeys.add(dupKey)

    if (seenItems.has(itemCode.toLowerCase())) {
      errors.push({ row: r.row, item_code: itemCode, reason: 'Opening Stock can only be posted once per Item; this Item appears more than once in the file.' })
      return
    }
    seenItems.add(itemCode.toLowerCase())

    resolvedRows.push({
      row: r.row,
      item,
      quantity: qty,
      store_location_id,
      comment: r.comment?.toString().trim() || null,
    })
  })

  if (errors.length > 0) {
    return NextResponse.json({ errors }, { status: 400 })
  }

  // ── All rows valid — post each as an opening_stock transaction ─────────
  const importReference = randomUUID()
  const postedTransactions: any[] = []

  for (const r of resolvedRows) {
    const previous_stock = 0
    const resulting_stock = roundStock(r.quantity)
    const reserved = Number(r.item.reserved_stock) || 0

    const { data: txn, error: txnError } = await service
      .from('inventory_stock_transactions')
      .insert({
        item_id: r.item.id,
        transaction_type: 'opening_stock',
        transaction_date: as_on_date,
        store_location_id: r.store_location_id,
        quantity_change: r.quantity,
        previous_stock,
        resulting_stock,
        comment: r.comment,
        import_reference: importReference,
        created_by: user.id,
      })
      .select()
      .single()

    if (txnError) {
      return NextResponse.json({
        error: `Import stopped at row ${r.row} (${r.item.item_code}): ${txnError.message}. Rows already posted in this batch remain applied.`,
        posted_rows: postedTransactions.length,
      }, { status: 500 })
    }

    await service
      .from('inventory_items')
      .update({
        current_stock: resulting_stock,
        available_stock: Math.max(0, resulting_stock - reserved),
        updated_at: new Date().toISOString(),
      })
      .eq('id', r.item.id)

    postedTransactions.push(txn)
  }

  return NextResponse.json({
    import_reference: importReference,
    posted_rows: postedTransactions.length,
  }, { status: 201 })
}
