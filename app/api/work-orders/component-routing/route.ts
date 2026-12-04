import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { resolveComponentRouting } from '@/lib/work-order-routing'

// GET /api/work-orders/component-routing?inventory_item_id=...
// Read-only: resolves the applicable Component Routing revision and its ordered operations
// for a component. A missing/unusable routing is returned as `error` (HTTP 200) so the
// Work Order screen can explain it; nothing is created or changed.
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const itemId = new URL(request.url).searchParams.get('inventory_item_id')?.trim()
  if (!itemId) return NextResponse.json({ error: 'inventory_item_id is required' }, { status: 400 })

  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )

  const { data: item, error: itemError } = await service
    .from('inventory_items')
    .select('id, item_code')
    .eq('id', itemId)
    .maybeSingle()
  if (itemError) return NextResponse.json({ error: itemError.message }, { status: 500 })
  if (!item) return NextResponse.json({ error: 'The selected component Item was not found in Inventory.' }, { status: 400 })

  const preferredRoutingId = new URL(request.url).searchParams.get('routing_id')?.trim() || null
  const resolution = await resolveComponentRouting(service, item.id, item.item_code, preferredRoutingId)
  return NextResponse.json(resolution)
}
