import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/assembly/completion?assembly_order_id=xxx
// Returns the order + all operations for the completion screen
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const assembly_order_id = searchParams.get('assembly_order_id')

  const service = getServiceClient()

  // If a specific order requested, return it with operations
  if (assembly_order_id) {
    const isUuid = /^[0-9a-f-]{36}$/i.test(assembly_order_id)
    const { data: order, error: orderErr } = isUuid
      ? await service.from('assembly_orders').select('*').eq('id', assembly_order_id).single()
      : await service.from('assembly_orders').select('*').eq('asm_number', assembly_order_id).single()

    if (orderErr || !order) {
      return NextResponse.json({ error: orderErr?.message ?? 'Not found' }, { status: 404 })
    }

    const { data: operations } = await service
      .from('assembly_operations')
      .select('*')
      .eq('assembly_order_id', order.id)
      .order('seq_no', { ascending: true })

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

  // Otherwise return list of all assembly orders for picker (completed + in-progress)
  const { data: orders, error } = await service
    .from('assembly_orders')
    .select('id, asm_number, customer_name, customer_order_no, component_name, pump_model, status, priority, delivery_date, team_assigned, team_leader, work_centre, completed_at, completed_by, assembly_qty, completed_qty, rejected_qty, good_qty, rework_qty')
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ orders: orders ?? [] })
}

// PATCH /api/assembly/completion — mark an order as Assembly Completed or Sent To Testing
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { assembly_order_id, action, ...fields } = body
  if (!assembly_order_id) return NextResponse.json({ error: 'assembly_order_id required' }, { status: 400 })

  const service = getServiceClient()

  // Determine status from action or explicit status field
  let newStatus = fields.status ?? 'Assembly Completed'
  if (action === 'send_to_testing') newStatus = 'Sent To Testing'
  if (action === 'complete')        newStatus = 'Assembly Completed'

  const now = new Date().toISOString()
  const { data, error } = await service
    .from('assembly_orders')
    .update({
      ...fields,
      status:       newStatus,
      completed_at: fields.completed_at ?? now,
      updated_by:   user.id,
    })
    .eq('id', assembly_order_id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // When sending to testing: create a testing_orders record if the table exists
  if (action === 'send_to_testing' && data) {
    const { error: testErr } = await service
      .from('testing_orders')
      .insert({
        assembly_order_id: data.id,
        asm_number:        data.asm_number,
        work_order_id:     data.work_order_id,
        wo_number:         data.wo_number,
        order_id:          data.order_id,
        order_number:      data.order_number,
        customer_name:     data.customer_name,
        customer_order_no: data.customer_order_no,
        component_code:    data.component_code,
        component_name:    data.component_name,
        pump_model:        data.pump_model,
        uom:               data.uom,
        test_qty:          data.completed_qty ?? data.assembly_qty ?? 0,
        good_qty:          data.good_qty ?? 0,
        rejected_qty:      data.rejected_qty ?? 0,
        rework_qty:        data.rework_qty ?? 0,
        status:            'Pending',
        priority:          data.priority ?? 'Medium',
        delivery_date:     data.delivery_date,
        created_by:        user.id,
        updated_by:        user.id,
      })
    // Ignore error if testing_orders table does not exist yet — do not block completion
    if (testErr && !testErr.message?.includes('does not exist')) {
      console.error('[assembly/completion] Failed to create testing_orders row:', testErr.message)
    }
  }

  return NextResponse.json({ order: data })
}
