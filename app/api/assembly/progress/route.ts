import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/assembly/progress?assembly_order_id=xxx
// Returns the order + its operations enriched with progress data
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const assembly_order_id = searchParams.get('assembly_order_id')
  if (!assembly_order_id) return NextResponse.json({ error: 'assembly_order_id required' }, { status: 400 })

  const service = getServiceClient()

  const [{ data: order, error: orderErr }, { data: operations }] = await Promise.all([
    service.from('assembly_orders').select('*').eq('id', assembly_order_id).single(),
    service
      .from('assembly_operations')
      .select('*')
      .eq('assembly_order_id', assembly_order_id)
      .order('seq_no', { ascending: true }),
  ])

  if (orderErr || !order) {
    return NextResponse.json({ error: orderErr?.message ?? 'Order not found' }, { status: 404 })
  }

  return NextResponse.json({ order, operations: operations ?? [] })
}

// PATCH /api/assembly/progress — update an operation's progress
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.id) return NextResponse.json({ error: 'operation id required' }, { status: 400 })

  const service = getServiceClient()
  const { id, ...fields } = body

  const { data, error } = await service
    .from('assembly_operations')
    .update({ ...fields, updated_by: user.id, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ operation: data })
}

// POST /api/assembly/progress — mark assembly complete / pause
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { assembly_order_id, action } = body
  if (!assembly_order_id || !action) {
    return NextResponse.json({ error: 'assembly_order_id and action required' }, { status: 400 })
  }

  const service = getServiceClient()

  let newStatus = ''
  if (action === 'mark_complete')    newStatus = 'Assembly Completed'
  else if (action === 'start')       newStatus = 'Assembly In Progress'
  else if (action === 'pause')       newStatus = 'On Hold'
  else if (action === 'resume')      newStatus = 'Assembly In Progress'
  else if (action === 'send_to_testing') newStatus = 'Sent To Testing'

  if (!newStatus) return NextResponse.json({ error: 'Unknown action' }, { status: 400 })

  const { data, error } = await service
    .from('assembly_orders')
    .update({ status: newStatus, updated_by: user.id })
    .eq('id', assembly_order_id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ order: data })
}
