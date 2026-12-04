import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { emptyItemWip, loadWipByItem } from '@/lib/inventory/wip'
import { hasWorkOrderOperationsAccess } from '@/lib/work-orders/operations-access'

// GET /api/inventory/items/[id]/wip
// Read-only Work In Progress breakdown for one Item. Uses the same calculation as the Inventory list
// WIP column, so the sidebar always adds up to the list quantity.
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id: slug } = await params
  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )

  const { data: rows, error } = await service
    .from('inventory_items')
    .select('id, item_code, item_name, inventory_uoms ( abbreviation, name )')
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const item =
    (rows ?? []).find((r: any) => r.id === slug) ??
    (rows ?? []).find((r: any) => r.item_code.toLowerCase().replace(/-/g, '') === slug)
  if (!item) return NextResponse.json({ error: 'Item not found' }, { status: 404 })

  let wip
  try {
    const all = await loadWipByItem(service)
    wip = all.get((item as any).id) ?? emptyItemWip()
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? 'Could not load Work In Progress' }, { status: 500 })
  }

  // A user without Work Order Operations screen access still sees the WIP, but the WO Number is plain text.
  const access = await hasWorkOrderOperationsAccess(service, user.id)

  return NextResponse.json({
    item: {
      id: (item as any).id,
      item_code: (item as any).item_code,
      item_name: (item as any).item_name,
      uom_abbr: (item as any).inventory_uoms?.abbreviation ?? null,
      uom_name: (item as any).inventory_uoms?.name ?? null,
    },
    can_open_wo: access.allowed === true,
    wip,
  })
}
