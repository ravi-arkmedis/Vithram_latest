import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/jo-vendor-returns — list all vendor returns
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const jo_id = searchParams.get('jo_id')

  const service = getServiceClient()
  let query = service
    .from('jo_vendor_returns')
    .select('*')
    .order('return_date', { ascending: false })

  if (jo_id) query = query.eq('job_order_id', jo_id)

  const { data, error } = await query
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ returns: data ?? [] })
}

// POST /api/jo-vendor-returns — record material returned by vendor
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const service = getServiceClient()

  const { data: ret, error } = await service
    .from('jo_vendor_returns')
    .insert({
      job_order_id:   body.job_order_id,
      jo_number:      body.jo_number      || null,
      component_code: body.component_code || null,
      component_name: body.component_name || null,
      uom:            body.uom            || null,
      returned_qty:   Number(body.returned_qty) || 0,
      return_date:    body.return_date    || new Date().toISOString().split('T')[0],
      dc_number:      body.dc_number      || null,
      vehicle_no:     body.vehicle_no     || null,
      vendor_code:    body.vendor_code    || null,
      vendor_name:    body.vendor_name    || null,
      qc_required:    body.qc_required    || 'Yes',
      qc_status:      'Pending',
      destination:    body.destination    || 'Next Operation',
      remarks:        body.remarks        || null,
      created_by:     user.id,
      updated_by:     user.id,
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Update JO returned_qty and material_return_status
  const { data: jo } = await service
    .from('job_orders')
    .select('job_order_qty, returned_qty')
    .eq('id', body.job_order_id)
    .single()

  if (jo) {
    const newReturned = (Number(jo.returned_qty) || 0) + (Number(body.returned_qty) || 0)
    const returnStatus = newReturned >= Number(jo.job_order_qty) ? 'Returned' : 'Partially Returned'
    await service
      .from('job_orders')
      .update({ returned_qty: newReturned, material_return_status: returnStatus, actual_return_date: body.return_date || null })
      .eq('id', body.job_order_id)
  }

  return NextResponse.json({ return: ret }, { status: 201 })
}

// PATCH /api/jo-vendor-returns — update QC result of a return + unlock next routing operation
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.id) return NextResponse.json({ error: 'id is required' }, { status: 400 })

  const service = getServiceClient()
  const { id, ...fields } = body

  // Stamp QC inspector and time if a qc_status is being set
  if (fields.qc_status) {
    fields.qc_inspected_by = user.id
    fields.qc_inspected_at = new Date().toISOString()
  }

  const { data: ret, error } = await service
    .from('jo_vendor_returns')
    .update({ ...fields, updated_by: user.id })
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // ── Routing unlock: when QC is Accepted, find and unlock the next operation ──
  if (fields.qc_status === 'Accepted' && ret.job_order_id) {
    // Get the JO to find its work_order_id and routing seq
    const { data: jo } = await service
      .from('job_orders')
      .select('work_order_id, wo_number, operation_no')
      .eq('id', ret.job_order_id)
      .single()

    if (jo?.work_order_id && jo?.operation_no != null) {
      // Find the next operation execution (seq_no > this JO's operation_no, lowest first)
      const { data: nextOp } = await service
        .from('work_order_operation_executions')
        .select('id, seq_no, status')
        .eq('work_order_id', jo.work_order_id)
        .gt('seq_no', Number(jo.operation_no))
        .in('status', ['Pending', 'Waiting'])
        .order('seq_no', { ascending: true })
        .limit(1)
        .single()

      if (nextOp) {
        const now = new Date().toISOString()
        await service
          .from('work_order_operation_executions')
          .update({
            status:               'Pending',
            unlocked_at:          now,
            unlock_source:        'JO_QC_PASS',
            unlock_reference_id:  id,
            updated_by:           user.id,
          })
          .eq('id', nextOp.id)

        // Mark the return as having unlocked the next operation
        await service
          .from('jo_vendor_returns')
          .update({
            next_operation_unlocked:      true,
            next_operation_execution_id:  nextOp.id,
          })
          .eq('id', id)
      }
    }
  }

  return NextResponse.json({ return: ret })
}
