import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/work-orders/routing-operations?work_order_id=xxx
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const workOrderId = searchParams.get('work_order_id')
  if (!workOrderId) return NextResponse.json({ error: 'work_order_id is required' }, { status: 400 })

  const service = getServiceClient()
  const { data, error } = await service
    .from('work_order_routing_operations')
    .select('*')
    .eq('work_order_id', workOrderId)
    .order('seq_no', { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ operations: data ?? [] })
}

// POST /api/work-orders/routing-operations — add a new operation
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.work_order_id) return NextResponse.json({ error: 'work_order_id is required' }, { status: 400 })
  if (!body.operation_code?.trim()) return NextResponse.json({ error: 'operation_code is required' }, { status: 400 })
  if (!body.operation_name?.trim()) return NextResponse.json({ error: 'operation_name is required' }, { status: 400 })

  const service = getServiceClient()
  const { data, error } = await service
    .from('work_order_routing_operations')
    .insert({
      work_order_id:       body.work_order_id,
      seq_no:              body.seq_no ?? 10,
      operation_code:      body.operation_code.trim(),
      operation_name:      body.operation_name.trim(),
      work_center_code:    body.work_center_code?.trim() || null,
      work_center_id:      body.work_center_id || null,
      operation_desc:      body.operation_desc?.trim() || null,
      std_time_min:        Number(body.std_time_min) || 0,
      setup_time_min:      Number(body.setup_time_min) || 0,
      move_time_min:       Number(body.move_time_min) || 0,
      queue_time_min:      Number(body.queue_time_min) || 0,
      qc_required:         body.qc_required ?? false,
      outsource_allowed:   body.outsource_allowed ?? false,
      inspection_required: body.inspection_required ?? false,
      preferred_vendor:    body.preferred_vendor?.trim() || null,
      vendor_lead_time_days: body.vendor_lead_time_days ? Number(body.vendor_lead_time_days) : null,
      expected_return_days:  body.expected_return_days ? Number(body.expected_return_days) : null,
      default_jo_vendor:   body.default_jo_vendor?.trim() || null,
      outsource_op_desc:   body.outsource_op_desc?.trim() || null,
      outsource_remarks:   body.outsource_remarks?.trim() || null,
      qc_checkpoint:       body.qc_checkpoint?.trim() || null,
      remarks:             body.remarks?.trim() || null,
      created_by:          user.id,
      updated_by:          user.id,
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ operation: data })
}

// PATCH /api/work-orders/routing-operations — update an operation
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.id) return NextResponse.json({ error: 'id is required' }, { status: 400 })

  const service = getServiceClient()
  const { id, ...fields } = body
  const { data, error } = await service
    .from('work_order_routing_operations')
    .update({ ...fields, updated_by: user.id })
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ operation: data })
}

// DELETE /api/work-orders/routing-operations?id=xxx
export async function DELETE(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const id = searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 })

  const service = getServiceClient()
  const { error } = await service
    .from('work_order_routing_operations')
    .delete()
    .eq('id', id)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
