import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/dispatch — list dispatch orders
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const status   = searchParams.get('status')
  const search   = searchParams.get('search')
  const page     = Math.max(1, parseInt(searchParams.get('page') ?? '1'))
  const pageSize = Math.min(100, parseInt(searchParams.get('page_size') ?? '20'))

  const service = getServiceClient()
  let q = service
    .from('dispatch_orders')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1)

  if (status && status !== 'All') q = q.eq('status', status)
  if (search) q = q.or(
    `do_number.ilike.%${search}%,order_number.ilike.%${search}%,` +
    `customer_name.ilike.%${search}%,wo_number.ilike.%${search}%`
  )

  const { data, error, count } = await q
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // KPI counts
  const { data: all } = await service.from('dispatch_orders').select('status')
  const kpis = {
    total:      all?.length ?? 0,
    ready:      all?.filter(r => ['Ready', 'Ready for Dispatch', 'Packing', 'Dispatch Documents', 'Transport'].includes(r.status)).length ?? 0,
    dispatched: all?.filter(r => r.status === 'Dispatched').length  ?? 0,
    in_transit: all?.filter(r => r.status === 'In Transit').length  ?? 0,
    delivered:  all?.filter(r => r.status === 'Delivered').length   ?? 0,
    closed:     all?.filter(r => r.status === 'Closed').length      ?? 0,
  }

  return NextResponse.json({ dispatches: data ?? [], total: count ?? 0, page, pageSize, kpis })
}

// POST /api/dispatch — create a new dispatch order
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const service = getServiceClient()

  const { data, error } = await service
    .from('dispatch_orders')
    .insert({ ...body, created_by: user.id, updated_by: user.id })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ dispatch: data }, { status: 201 })
}

// PATCH /api/dispatch — update dispatch order (status transitions)
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.id) return NextResponse.json({ error: 'id is required' }, { status: 400 })

  const service = getServiceClient()
  const { id, ...fields } = body

  // Auto-stamp dispatch_date when transitioning to Dispatched
  if (fields.status === 'Dispatched' && !fields.dispatch_date) {
    fields.dispatch_date = new Date().toISOString().split('T')[0]
  }

  const { data, error } = await service
    .from('dispatch_orders')
    .update({ ...fields, updated_by: user.id })
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // On Dispatched: close the work order + update CO current_stage
  if (fields.status === 'Dispatched') {
    if (data.work_order_id) {
      await service
        .from('work_orders')
        .update({ status: 'Closed', updated_at: new Date().toISOString() })
        .eq('id', data.work_order_id)
    }
    if (data.order_id) {
      await service
        .from('orders')
        .update({ current_stage: 'dispatch', updated_at: new Date().toISOString() })
        .eq('id', data.order_id)
    }
  }

  // On Delivered: advance CO stage to completed
  if (fields.status === 'Delivered' && data.order_id) {
    await service
      .from('orders')
      .update({ current_stage: 'completed', status: 'completed', updated_at: new Date().toISOString() })
      .eq('id', data.order_id)
  }

  return NextResponse.json({ dispatch: data })
}
