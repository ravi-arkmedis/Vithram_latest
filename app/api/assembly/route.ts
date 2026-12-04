import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { getAssemblyPreview } from '@/lib/assembly-order-preview'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/assembly — list assembly orders with optional filters + enhanced KPIs
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const status     = searchParams.get('status')
  const wo_number  = searchParams.get('wo_number')
  const search     = searchParams.get('search')
  const page       = Math.max(1, parseInt(searchParams.get('page') ?? '1'))
  const pageSize   = Math.min(100, parseInt(searchParams.get('page_size') ?? '10'))

  const service = getServiceClient()
  let q = service
    .from('assembly_orders')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1)

  if (status && status !== 'All') q = q.eq('status', status)
  if (wo_number) q = q.ilike('wo_number', `%${wo_number}%`)
  if (search) q = q.or(
    `component_code.ilike.%${search}%,component_name.ilike.%${search}%,asm_number.ilike.%${search}%,customer_name.ilike.%${search}%,pump_model.ilike.%${search}%`
  )

  const { data, error, count } = await q
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // KPI counts — fetch all statuses for aggregation
  const { data: all } = await service
    .from('assembly_orders')
    .select('status, co_value_lakhs, is_delayed, delivery_date, planned_end_date')

  const now = new Date()

  const kpis = {
    total:                  all?.length ?? 0,
    pending:                all?.filter(r => r.status === 'Pending').length ?? 0,
    ready_to_assemble:      all?.filter(r => r.status === 'Ready To Assemble').length ?? 0,
    waiting_components:     all?.filter(r => r.status === 'Waiting Components').length ?? 0,
    in_progress:            all?.filter(r => ['In Progress', 'Assembly In Progress'].includes(r.status)).length ?? 0,
    testing_pending:        all?.filter(r => ['Testing Pending', 'Sent To Testing', 'QC Pending'].includes(r.status)).length ?? 0,
    ready_for_dispatch:     all?.filter(r => r.status === 'Ready For Dispatch').length ?? 0,
    completed:              all?.filter(r => r.status === 'Completed').length ?? 0,
    delayed:                all?.filter(r => {
      if (r.is_delayed) return true
      const dueDate = r.delivery_date || r.planned_end_date
      if (!dueDate) return false
      return new Date(dueDate) < now && !['Completed', 'Ready For Dispatch'].includes(r.status)
    }).length ?? 0,
    // CO values per status
    co_pending:             (all?.filter(r => r.status === 'Pending').reduce((s, r) => s + (r.co_value_lakhs || 0), 0) ?? 0).toFixed(2),
    co_ready_to_assemble:   (all?.filter(r => r.status === 'Ready To Assemble').reduce((s, r) => s + (r.co_value_lakhs || 0), 0) ?? 0).toFixed(2),
    co_waiting_components:  (all?.filter(r => r.status === 'Waiting Components').reduce((s, r) => s + (r.co_value_lakhs || 0), 0) ?? 0).toFixed(2),
    co_in_progress:         (all?.filter(r => r.status === 'In Progress').reduce((s, r) => s + (r.co_value_lakhs || 0), 0) ?? 0).toFixed(2),
    co_testing_pending:     (all?.filter(r => r.status === 'Testing Pending' || r.status === 'QC Pending').reduce((s, r) => s + (r.co_value_lakhs || 0), 0) ?? 0).toFixed(2),
    co_ready_for_dispatch:  (all?.filter(r => r.status === 'Ready For Dispatch').reduce((s, r) => s + (r.co_value_lakhs || 0), 0) ?? 0).toFixed(2),
    co_delayed:             (all?.filter(r => r.is_delayed).reduce((s, r) => s + (r.co_value_lakhs || 0), 0) ?? 0).toFixed(2),
  }

  return NextResponse.json({ assemblies: data ?? [], total: count ?? 0, page, pageSize, kpis })
}

// POST /api/assembly — create a new assembly order
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const service = getServiceClient()

  // New, server-validated Customer Order flow. Legacy callers retain their original behavior.
  if (body.source_order_id && body.source_bom_id) {
    try {
      const preview = await getAssemblyPreview(service, body.source_order_id, body.source_bom_id)
      if (!('bom' in preview) || !preview.bom) throw new Error('Select a product on the Customer Order.')
      const b = preview.bom
      const qty = Number(b.order_qty)
      if (preview.remaining_qty < qty) return NextResponse.json({error:'An Assembly Order already covers this product quantity. Refresh the order.'},{status:409})
      if (!preview.all_available) return NextResponse.json({error:'Required components are short. Receive or replenish them before creating this Assembly Order.'},{status:409})
      const fields = {
        asm_number: '', order_id: preview.order.id, order_number: preview.order.order_number,
        customer_order_no: preview.order.order_number, customer_name: preview.order.customer_name,
        pump_model: b.product_name, component_code: b.product_code, component_name: b.product_name,
        assembly_qty: qty, uom: b.uom || 'Nos', delivery_date: preview.order.required_delivery_date || null,
        priority: ['High','Medium','Low'].includes(body.priority) ? body.priority : 'Medium',
        team_assigned: String(body.team_assigned||'').trim() || null,
        remarks: String(body.notes||'').trim() || null,
        sub_components: preview.components.map(c=>({component_code:c.component_code,component_name:c.component_name,qty_required:c.required_qty,qty_available:c.available_qty,uom:c.uom})),
        component_readiness:100, status:'Ready To Assemble', progress_pct:0,
        created_by:user.id,updated_by:user.id,
      }
      const {data:assembly,error:createError}=await service.from('assembly_orders').insert(fields).select().single()
      if(createError) throw createError
      return NextResponse.json({assembly},{status:201})
    } catch(e:any) {return NextResponse.json({error:e.message || 'Cannot create Assembly Order.'},{status:400})}
  }

  const { data, error } = await service
    .from('assembly_orders')
    .insert({ ...body, created_by: user.id, updated_by: user.id })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // If WO linked, update its status to reflect Assembly stage
  if (body.work_order_id) {
    await service
      .from('work_orders')
      .update({ status: 'In Process', updated_at: new Date().toISOString() })
      .eq('id', body.work_order_id)
      .eq('status', 'Completed')
  }

  return NextResponse.json({ assembly: data }, { status: 201 })
}

// PATCH /api/assembly — update status / qty on an assembly order
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.id) return NextResponse.json({ error: 'id is required' }, { status: 400 })

  const service = getServiceClient()
  const { id, ...fields } = body

  const { data, error } = await service
    .from('assembly_orders')
    .update({ ...fields, updated_by: user.id })
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // On Assembly Completed or Sent To Testing: update work order
  if (['Assembly Completed', 'Sent To Testing', 'Completed'].includes(fields.status ?? '') && data.work_order_id) {
    await service
      .from('work_orders')
      .update({ status: 'Completed', updated_at: new Date().toISOString() })
      .eq('id', data.work_order_id)
  }

  return NextResponse.json({ assembly: data })
}
