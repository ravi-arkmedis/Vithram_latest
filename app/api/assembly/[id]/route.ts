import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/assembly/[id] — fetch single order + operations + material issues
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const service = getServiceClient()

  // Fetch order — allow lookup by uuid OR asm_number
  const isUuid = /^[0-9a-f-]{36}$/i.test(id)
  const orderQuery = isUuid
    ? service.from('assembly_orders').select('*').eq('id', id).single()
    : service.from('assembly_orders').select('*').eq('asm_number', id).single()

  const { data: order, error: orderErr } = await orderQuery
  if (orderErr || !order) {
    return NextResponse.json({ error: orderErr?.message ?? 'Not found' }, { status: 404 })
  }

  // Fetch operations for this order
  const { data: operations } = await service
    .from('assembly_operations')
    .select('*')
    .eq('assembly_order_id', order.id)
    .order('seq_no', { ascending: true })

  // Fetch material issues for this order
  const { data: materials } = await service
    .from('assembly_material_issues')
    .select('*')
    .eq('assembly_order_id', order.id)
    .order('created_at', { ascending: true })

  return NextResponse.json({
    order,
    operations: operations ?? [],
    materials: materials ?? [],
  })
}

// PATCH /api/assembly/[id] — update the assembly order
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json()
  const service = getServiceClient()

  const { data, error } = await service
    .from('assembly_orders')
    .update({ ...body, updated_by: user.id })
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ order: data })
}
