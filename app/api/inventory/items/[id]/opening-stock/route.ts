import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import {
  getUomDecimals,
  validateQuantity,
  validateAsOnDate,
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

// POST /api/inventory/items/[id]/opening-stock
// Manual "Enter Opening Stock" entry for a single item. Creates an
// opening_stock row in inventory_stock_transactions and updates the item's
// read-only current_stock (and available_stock) from it.
// Opening Stock can only be posted once, and only as the item's first stock
// transaction. [id] can be either the item's real UUID, or the item_code-derived slug.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id: slug } = await params
  const service = getServiceClient()

  const { data: rows, error: lookupError } = await service
    .from('inventory_items')
    .select('id, item_code, current_stock, reserved_stock, created_at, inventory_uoms ( abbreviation, name )')

  if (lookupError) return NextResponse.json({ error: lookupError.message }, { status: 500 })

  const item = (rows ?? []).find((r: any) => r.id === slug)
    ?? (rows ?? []).find((r: any) => r.item_code.toLowerCase().replace(/-/g, '') === slug)

  if (!item) return NextResponse.json({ error: 'Item not found' }, { status: 404 })

  const body = await request.json()
  const { opening_quantity, as_on_date, store_location_id, comment } = body

  const uom = (item as any).inventory_uoms
  const decimals = getUomDecimals(uom?.abbreviation, uom?.name)

  const qtyCheck = validateQuantity(opening_quantity, decimals, 'Opening Quantity', uom?.abbreviation ?? uom?.name)
  if (!qtyCheck.ok) {
    return NextResponse.json({ error: qtyCheck.error }, { status: 400 })
  }
  const qty = qtyCheck.value

  const dateCheck = validateAsOnDate(as_on_date, (item as any).created_at)
  if (!dateCheck.ok) {
    return NextResponse.json({ error: dateCheck.error }, { status: 400 })
  }

  const prior = await findPriorStockActivity(service, [item as any])
  const priorKind = prior.get(item.id)
  if (priorKind === 'opening_posted') {
    return NextResponse.json({ error: OPENING_ALREADY_POSTED_MESSAGE }, { status: 409 })
  }
  if (priorKind === 'other_transaction') {
    return NextResponse.json({ error: OPENING_NOT_FIRST_MESSAGE }, { status: 409 })
  }

  // Opening Stock is the first transaction, so the starting balance is zero
  // and the resulting stock equals exactly what the user entered.
  const previous_stock = 0
  const resulting_stock = roundStock(qty)
  const reserved = Number(item.reserved_stock) || 0

  const { data: txn, error: txnError } = await service
    .from('inventory_stock_transactions')
    .insert({
      item_id: item.id,
      transaction_type: 'opening_stock',
      transaction_date: as_on_date,
      store_location_id: store_location_id || null,
      quantity_change: qty,
      previous_stock,
      resulting_stock,
      comment: comment?.trim() || null,
      created_by: user.id,
    })
    .select()
    .single()

  if (txnError) {
    // Unique index (scripts/130) guards against a concurrent double-post.
    if (txnError.code === '23505') {
      return NextResponse.json({ error: OPENING_ALREADY_POSTED_MESSAGE }, { status: 409 })
    }
    return NextResponse.json({ error: txnError.message }, { status: 500 })
  }

  const { data: updatedItem, error: updateError } = await service
    .from('inventory_items')
    .update({
      current_stock: resulting_stock,
      available_stock: Math.max(0, resulting_stock - reserved),
      updated_at: new Date().toISOString(),
    })
    .eq('id', item.id)
    .select()
    .single()

  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 })

  return NextResponse.json({ transaction: txn, item: updatedItem }, { status: 201 })
}
