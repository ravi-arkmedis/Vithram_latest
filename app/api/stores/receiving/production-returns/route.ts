import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { requireStoresAccess } from '@/lib/stores/access'
import { loadProductionReturns } from '@/lib/stores/production-returns'

export const dynamic = 'force-dynamic'

// GET /api/stores/receiving/production-returns — read-only list of saved Production returns, one row per saved return.
// Nothing is created or changed. A failed read returns an error, never an empty list.
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const denied = await requireStoresAccess(service, user.id)
  if (denied) return denied

  try {
    const returns = await loadProductionReturns(service)
    return NextResponse.json({ returns })
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Unknown error'
    const pending = /inventory_material_returns|does not exist|schema cache/i.test(message)
    return NextResponse.json(
      { error: pending ? 'Inventory database update is pending: run scripts/158_inventory_stock_sources_and_wo_handover.sql in Supabase first.' : message },
      { status: 500 },
    )
  }
}
