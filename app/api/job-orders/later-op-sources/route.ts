import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { getLaterOpSources } from '@/lib/job-order-later-op'

// GET /api/job-orders/later-op-sources?work_order_id=...&exclude_jo_id=...
// Strictly read-only. Accepted returns of one Work Order that can feed its next operation.
// Drafts reserve nothing, so the JO being edited is excluded only to hide its own reservation.
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const params = new URL(request.url).searchParams
  const workOrderId = params.get('work_order_id')
  if (!workOrderId) return NextResponse.json({ rows: [], setupMissing: false, error: null })

  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
  const result = await getLaterOpSources(service, workOrderId, params.get('exclude_jo_id') || null)
  return NextResponse.json(result)
}
