import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { MATERIAL_SETUP_HINT, normalizeSavedRows } from '@/lib/work-order-materials'
import { normStatus } from '@/lib/work-order-lifecycle'
import { requireStoresAccess } from '@/lib/stores/access'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/stores/wo-material-requests — read-only. The Stores request for a Work Order is its
// CURRENT saved material plan, available as soon as the Work Order is Released. Draft and
// Cancelled Work Orders have no request, and superseded amendment versions live only in
// work_order_versions, so they can never appear here as extra requests. Nothing is written.
//   ?wo_id=<uuid> limits the result to one Work Order.
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const woId = request.nextUrl.searchParams.get('wo_id')?.trim() ?? ''
  const service = getServiceClient()
  const denied = await requireStoresAccess(service, user.id)
  if (denied) return denied

  let query = service
    .from('work_orders')
    .select('id, wo_number, status, amendment_no, inventory_item_id, component_code, component_name, uom, work_order_qty, raw_materials, updated_at')
    .order('created_at', { ascending: false })
    .limit(500)
  if (woId) query = query.eq('id', woId)

  const { data, error } = await query
  if (error) {
    const pending = /raw_materials|does not exist|schema cache/i.test(error.message)
    return NextResponse.json({ error: pending ? MATERIAL_SETUP_HINT : error.message }, { status: 500 })
  }

  const requests = (data ?? [])
    .filter((wo: any) => !['draft', 'cancelled'].includes(normStatus(wo.status)))
    .map((wo: any) => ({
      work_order_id: wo.id,
      wo_number: wo.wo_number,
      wo_status: wo.status,
      amendment_no: Number(wo.amendment_no ?? 0),
      component: {
        inventory_item_id: wo.inventory_item_id,
        item_code: wo.component_code,
        item_name: wo.component_name,
        uom: wo.uom,
        work_order_qty: Number(wo.work_order_qty ?? 0),
      },
      materials: normalizeSavedRows(wo.raw_materials),
      updated_at: wo.updated_at,
    }))
    .filter((r: any) => r.materials.length > 0)

  return NextResponse.json({ requests })
}
