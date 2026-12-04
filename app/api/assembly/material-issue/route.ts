import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/assembly/material-issue?asm_id=<uuid>&asm_number=<str>
// Returns the assembly order header + its material issue lines
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const asmId     = searchParams.get('asm_id')
  const asmNumber = searchParams.get('asm_number')
  const page      = Math.max(1, parseInt(searchParams.get('page') ?? '1'))
  const pageSize  = Math.min(100, parseInt(searchParams.get('page_size') ?? '50'))

  const service = getServiceClient()

  // Fetch all assembly orders (for picker) or a specific one
  if (!asmId && !asmNumber) {
    const { data: orders, error } = await service
      .from('assembly_orders')
      .select('id, asm_number, customer_name, component_name, pump_model, status, priority, delivery_date, team_assigned, assembly_qty, uom, planned_start_date, customer_order_no, assigned_to')
      .not('status', 'in', '("Completed","Ready For Dispatch")')
      .order('created_at', { ascending: false })
      .range((page - 1) * pageSize, page * pageSize - 1)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ orders: orders ?? [] })
  }

  // Fetch specific order
  const isUuid = asmId && /^[0-9a-f-]{36}$/i.test(asmId)
  const orderQ = isUuid
    ? service.from('assembly_orders').select('*').eq('id', asmId!).single()
    : service.from('assembly_orders').select('*').eq('asm_number', asmNumber!).single()

  const { data: order, error: orderErr } = await orderQ
  if (orderErr || !order) return NextResponse.json({ error: 'Order not found' }, { status: 404 })

  // Fetch all material lines for this order (seeded from BOM + any issued records)
  const { data: lines, error: linesErr } = await service
    .from('assembly_material_issues')
    .select('*')
    .eq('assembly_order_id', order.id)
    .order('created_at', { ascending: true })

  if (linesErr) return NextResponse.json({ error: linesErr.message }, { status: 500 })

  return NextResponse.json({ order, lines: lines ?? [] })
}

// POST /api/assembly/material-issue — bulk issue materials
// Strategy: update existing Reserve rows in-place; insert only genuinely new lines.
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { assembly_order_id, asm_number, lines, store_name, work_centre, rack_bin, issued_to_operator, reference_note, remarks } = body

  if (!assembly_order_id || !lines?.length) {
    return NextResponse.json({ error: 'assembly_order_id and lines are required' }, { status: 400 })
  }

  const service = getServiceClient()
  const today = new Date().toISOString().slice(0, 10)

  // Fetch existing rows so we can update rather than duplicate
  const { data: existingRows } = await service
    .from('assembly_material_issues')
    .select('id, component_code, transaction_type')
    .eq('assembly_order_id', assembly_order_id)

  const existingMap = new Map<string, string>() // component_code → id
  ;(existingRows ?? []).forEach((r: any) => {
    if (!existingMap.has(r.component_code)) {
      existingMap.set(r.component_code, r.id)
    }
  })

  const toUpdate: Array<{ id: string; fields: any }> = []
  const toInsert: any[] = []

  for (const line of lines) {
    const existingId = existingMap.get(line.component_code)
    const common = {
      issued_qty:        line.issue_qty ?? 0,
      issue_qty:         line.issue_qty ?? 0,
      available_qty:     line.available_qty ?? 0,
      reserved_qty:      line.reserved_qty ?? 0,
      required_qty:      line.required_qty ?? 0,
      lot_number:        line.lot_number ?? null,
      batch_no:          line.batch_no ?? null,
      store_location:    line.store_location ?? line.storage_location ?? null,
      store_name:        store_name ?? null,
      work_centre:       work_centre ?? null,
      rack_bin:          rack_bin ?? null,
      issued_to_operator: issued_to_operator ?? null,
      reference_note:    reference_note ?? null,
      remarks:           remarks ?? null,
      specification:     line.specification ?? null,
      line_status:       line.line_status ?? 'Ready',
      transaction_type:  'Issue',
      issue_date:        today,
      issued_by:         user.id,
      updated_by:        user.id,
    }

    if (existingId) {
      toUpdate.push({ id: existingId, fields: common })
    } else {
      toInsert.push({
        assembly_order_id,
        asm_number,
        component_code: line.component_code,
        component_name: line.component_name,
        uom:            line.uom ?? 'Nos',
        ...common,
        created_by: user.id,
      })
    }
  }

  // Update existing rows
  for (const { id, fields } of toUpdate) {
    await service.from('assembly_material_issues').update(fields).eq('id', id)
  }

  // Insert new rows
  if (toInsert.length > 0) {
    await service.from('assembly_material_issues').insert(toInsert)
  }

  // Update assembly order status: Pending/Ready To Assemble → Material Issued
  await service
    .from('assembly_orders')
    .update({
      status: 'Material Issued',
      last_activity: 'Materials issued to assembly',
      last_activity_at: new Date().toISOString(),
      updated_by: user.id,
    })
    .eq('id', assembly_order_id)
    .in('status', ['Pending', 'Ready To Assemble', 'Components Pending'])

  return NextResponse.json({ updated: toUpdate.length, inserted: toInsert.length }, { status: 200 })
}

// DELETE /api/assembly/material-issue?id=xxx — delete a single material line
export async function DELETE(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const id = searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })

  const service = getServiceClient()
  const { error } = await service.from('assembly_material_issues').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ deleted: true })
}

// PATCH /api/assembly/material-issue — update a single line (e.g. adjust issue_qty)
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.id) return NextResponse.json({ error: 'id is required' }, { status: 400 })

  const service = getServiceClient()
  const { id, ...fields } = body

  const { data, error } = await service
    .from('assembly_material_issues')
    .update({ ...fields, updated_by: user.id })
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ line: data })
}
