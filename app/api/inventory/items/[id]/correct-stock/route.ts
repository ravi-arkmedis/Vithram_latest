import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import {
  getUomDecimals,
  validateQuantity,
  isValidIsoDate,
  todayIso,
  roundStock,
  REACTIVATE_BEFORE_CORRECTION_MESSAGE,
} from '@/lib/inventory/stock-rules'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// POST /api/inventory/items/[id]/correct-stock
// "Correct Stock" action. Compares the system Current Stock against the
// user-entered Actual Physical Stock, records the difference as a
// stock_correction transaction, and updates the item's read-only
// current_stock (and available_stock) accordingly.
// Inactive items cannot be corrected until they are reactivated.
// [id] can be either the item's real UUID, or the item_code-derived slug.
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
    .select('id, item_code, status, current_stock, reserved_stock, created_at, inventory_uoms ( abbreviation, name )')

  if (lookupError) return NextResponse.json({ error: lookupError.message }, { status: 500 })

  const item = (rows ?? []).find((r: any) => r.id === slug)
    ?? (rows ?? []).find((r: any) => r.item_code.toLowerCase().replace(/-/g, '') === slug)

  if (!item) return NextResponse.json({ error: 'Item not found' }, { status: 404 })

  if (String((item as any).status ?? '').toLowerCase() === 'inactive') {
    return NextResponse.json({ error: REACTIVATE_BEFORE_CORRECTION_MESSAGE }, { status: 409 })
  }

  const body = await request.json()
  const { actual_physical_stock, reason, correction_date } = body

  const uom = (item as any).inventory_uoms
  const decimals = getUomDecimals(uom?.abbreviation, uom?.name)

  const actualCheck = validateQuantity(
    actual_physical_stock,
    decimals,
    'Actual Physical Stock',
    uom?.abbreviation ?? uom?.name,
  )
  if (!actualCheck.ok) {
    return NextResponse.json({ error: actualCheck.error }, { status: 400 })
  }
  const actual = actualCheck.value

  if (!reason?.trim()) {
    return NextResponse.json({ error: 'Reason for Correction is required.' }, { status: 400 })
  }

  if (!isValidIsoDate(correction_date)) {
    return NextResponse.json({ error: 'Correction Date is required and must be a valid date.' }, { status: 400 })
  }
  if (correction_date !== todayIso()) {
    return NextResponse.json(
      { error: 'Correction Date must be today. Past or future dates are not allowed.' },
      { status: 400 },
    )
  }

  const previous_stock = Number(item.current_stock) || 0
  const difference = roundStock(actual - previous_stock)
  const allocations = Array.isArray(body.allocations) ? body.allocations : []
  const requestKey =
    typeof body.request_key === 'string' && body.request_key.trim() ? body.request_key.trim().slice(0, 100) : null

  if (difference !== 0 && allocations.length === 0) {
    return NextResponse.json(
      { error: 'Choose which stock source the correction applies to before posting.' },
      { status: 400 },
    )
  }

  // One locked database transaction validates the per-source allocation, posts the correction exactly as
  // before and records which source gained or lost the quantity. Reserved Stock is never changed here.
  const { data: result, error: rpcError } = await service.rpc('inventory_correct_stock_with_allocations', {
    p_item_id: item.id,
    p_actual: actual,
    p_reason: reason.trim(),
    p_date: correction_date,
    p_user_id: user.id,
    p_allocations: allocations,
    p_request_key: requestKey,
  })

  if (rpcError) {
    const pending = /inventory_correct_stock_with_allocations|schema cache|could not find the function/i.test(rpcError.message)
    return NextResponse.json(
      {
        error: pending
          ? 'Inventory database update is pending: run scripts/200_inventory_source_linked_stock_and_correction_allocation.sql in Supabase first.'
          : rpcError.message.replace(/^.*?EXCEPTION:\s*/i, ''),
      },
      { status: pending ? 500 : 400 },
    )
  }

  return NextResponse.json({ result }, { status: 201 })
}
