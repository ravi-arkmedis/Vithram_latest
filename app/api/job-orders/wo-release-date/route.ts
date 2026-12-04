import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { getWoReleaseDate } from '@/lib/job-order-server'

// GET /api/job-orders/wo-release-date?work_order_id=... — actual Release date of a Work Order
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const workOrderId = new URL(request.url).searchParams.get('work_order_id')
  if (!workOrderId) return NextResponse.json({ releaseDate: null })

  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
  const { date, error } = await getWoReleaseDate(service, workOrderId)
  if (error) return NextResponse.json({ error }, { status: 500 })
  return NextResponse.json({ releaseDate: date })
}
