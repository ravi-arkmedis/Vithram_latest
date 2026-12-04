import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { getReplacementNeeds } from '@/lib/job-order-replacement'

// GET /api/job-orders/replacement-needs?work_order_id=...
// Strictly read-only. Outstanding non-reusable QC replacement needs of one Work Order. A need whose replacement JO
// has already been sent is not listed; a need that already has an unsent replacement JO carries that JO.
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const workOrderId = new URL(request.url).searchParams.get('work_order_id')
  if (!workOrderId) return NextResponse.json({ needs: [], setupMissing: false, error: null })

  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
  const result = await getReplacementNeeds(service, workOrderId)
  return NextResponse.json(result)
}
