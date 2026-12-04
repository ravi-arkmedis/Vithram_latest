import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { ITEM_STATUSES, getItemStatusImpact } from '@/lib/inventory/item-status'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

async function resolveItem(service: ReturnType<typeof getServiceClient>, slug: string) {
  const { data: rows, error } = await service
    .from('inventory_items')
    .select('id, item_code, status, current_stock')
  if (error) return { error: error.message, item: null }
  const item =
    (rows ?? []).find((r: any) => r.id === slug) ??
    (rows ?? []).find((r: any) => r.item_code.toLowerCase().replace(/-/g, '') === slug)
  return { error: null, item: item ?? null }
}

// GET /api/inventory/items/[id]/status
// Returns the linked references (active vs historical), whether deactivation is blocked,
// and the status change history. Used for the warning shown before a status change.
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id: slug } = await params
  const service = getServiceClient()
  const { item, error } = await resolveItem(service, slug)
  if (error) return NextResponse.json({ error }, { status: 500 })
  if (!item) return NextResponse.json({ error: 'Item not found' }, { status: 404 })

  const impact = await getItemStatusImpact(service, item.id, Number(item.current_stock) || 0)

  const { data: history } = await service
    .from('inventory_item_status_history')
    .select('id, from_status, to_status, reason, changed_by_name, changed_at')
    .eq('item_id', item.id)
    .order('changed_at', { ascending: false })

  return NextResponse.json({ status: item.status, impact, history: history ?? [] })
}

// POST /api/inventory/items/[id]/status
// Body: { status: 'active' | 'inactive', reason: string }
// Changes only the status. Stock, history and identity are never touched; no approval is needed.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id: slug } = await params
  const body = await request.json().catch(() => ({}))
  const nextStatus = String(body?.status ?? '').trim().toLowerCase()
  const reason = String(body?.reason ?? '').trim()

  if (!(ITEM_STATUSES as readonly string[]).includes(nextStatus)) {
    return NextResponse.json({ error: 'Status must be Active or Inactive.' }, { status: 400 })
  }
  if (!reason) {
    return NextResponse.json(
      { error: `A reason is required to ${nextStatus === 'inactive' ? 'deactivate' : 'reactivate'} this item.` },
      { status: 400 },
    )
  }

  const service = getServiceClient()
  const { item, error } = await resolveItem(service, slug)
  if (error) return NextResponse.json({ error }, { status: 500 })
  if (!item) return NextResponse.json({ error: 'Item not found' }, { status: 404 })

  const currentStatus = String(item.status ?? '').trim().toLowerCase()
  if (currentStatus === nextStatus) {
    return NextResponse.json({ error: `Item is already ${nextStatus}.` }, { status: 400 })
  }

  if (nextStatus === 'inactive') {
    const impact = await getItemStatusImpact(service, item.id, Number(item.current_stock) || 0)
    if (impact.blocked) {
      return NextResponse.json(
        { error: impact.block_reasons.join(' '), impact },
        { status: 409 },
      )
    }
  }

  const { error: updateError } = await service
    .from('inventory_items')
    .update({ status: nextStatus, updated_at: new Date().toISOString() })
    .eq('id', item.id)
  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 })

  const changedByName =
    (user.user_metadata as any)?.full_name ?? (user.user_metadata as any)?.name ?? user.email ?? null

  const { error: historyError } = await service.from('inventory_item_status_history').insert({
    item_id: item.id,
    item_code: item.item_code,
    from_status: item.status ?? null,
    to_status: nextStatus,
    reason,
    changed_by: user.id,
    changed_by_name: changedByName,
  })

  if (historyError) {
    // Roll the status back so a change is never saved without its audit record.
    await service
      .from('inventory_items')
      .update({ status: item.status })
      .eq('id', item.id)
    return NextResponse.json(
      { error: `Status change was not saved because it could not be recorded: ${historyError.message}` },
      { status: 500 },
    )
  }

  return NextResponse.json({ ok: true, status: nextStatus })
}
