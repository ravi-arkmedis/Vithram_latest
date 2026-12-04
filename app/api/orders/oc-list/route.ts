import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/orders/oc-list — every OC plus its saved amendment versions, in one call,
// so the OC List page can group amendments under their OC number without a request per row.
export async function GET() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()

  const [ordersRes, versionsRes] = await Promise.all([
    service.from('orders').select('*').order('created_at', { ascending: false }),
    service
      .from('order_amendments')
      .select('order_id, amendment_number, snapshot, created_at')
      .order('amendment_number', { ascending: true }),
  ])

  if (ordersRes.error) return NextResponse.json({ error: ordersRes.error.message }, { status: 500 })

  // The amendments table may not exist yet: treat that as "no amendments".
  const versions: Record<string, Array<{ amendment_number: number; created_at: string; order: unknown }>> = {}
  if (!versionsRes.error) {
    for (const row of versionsRes.data ?? []) {
      const key = row.order_id as string
      if (!versions[key]) versions[key] = []
      versions[key].push({
        amendment_number: row.amendment_number as number,
        created_at: row.created_at as string,
        order: row.snapshot,
      })
    }
  }

  return NextResponse.json({ orders: ordersRes.data ?? [], versions })
}
