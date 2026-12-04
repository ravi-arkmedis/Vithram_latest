import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/bom?order_id=...
// Returns: { bom: order_bom row, items: order_bom_items[], order: orders row }
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const order_id = searchParams.get('order_id')?.trim() ?? ''

  if (!order_id) {
    return NextResponse.json({ error: 'order_id is required.' }, { status: 400 })
  }

  const service = getServiceClient()

  // Fetch the order, bom header, and bom items in parallel
  const [orderRes, bomRes] = await Promise.all([
    service
      .from('orders')
      .select('id, order_number, customer_name, required_delivery_date, risk_score, status, line_items, created_at')
      .eq('id', order_id)
      .single(),
    service
      .from('order_bom')
      .select('*')
      .eq('order_id', order_id)
      .maybeSingle(),
  ])

  if (orderRes.error) {
    return NextResponse.json({ error: orderRes.error.message }, { status: 404 })
  }

  if (!bomRes.data) {
    // BOM not yet generated for this order
    return NextResponse.json({ order: orderRes.data, bom: null, items: [] })
  }

  // Fetch all bom items for this bom
  const { data: items, error: itemsError } = await service
    .from('order_bom_items')
    .select('*')
    .eq('order_bom_id', bomRes.data.id)
    .order('bom_level', { ascending: true })

  if (itemsError) {
    return NextResponse.json({ error: itemsError.message }, { status: 500 })
  }

  return NextResponse.json({
    order: orderRes.data,
    bom: bomRes.data,
    items: items ?? [],
  })
}
