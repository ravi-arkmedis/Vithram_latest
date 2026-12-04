import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/testing-qc/[id] — full detail: order + parameters + readings + qc checklist + defects
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const service = getServiceClient()

  const [orderRes, paramsRes, readingsRes, qcRes, defectsRes] = await Promise.all([
    service.from('testing_orders').select('*').eq('id', id).single(),
    service.from('testing_parameters').select('*').eq('testing_order_id', id).order('seq_no', { ascending: true }),
    service.from('testing_readings').select('*').eq('testing_order_id', id).order('tested_on', { ascending: false }),
    service.from('testing_qc_checklist').select('*').eq('testing_order_id', id).order('created_at', { ascending: true }),
    service.from('testing_defects').select('*').eq('testing_order_id', id).order('identified_on', { ascending: false }),
  ])

  if (orderRes.error || !orderRes.data) {
    return NextResponse.json({ error: orderRes.error?.message ?? 'Not found' }, { status: 404 })
  }

  return NextResponse.json({
    order:      orderRes.data,
    parameters: paramsRes.data  ?? [],
    readings:   readingsRes.data ?? [],
    qc_items:   qcRes.data      ?? [],
    defects:    defectsRes.data ?? [],
  })
}

// POST /api/testing-qc/[id] — add a reading or QC checkpoint or defect
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json()
  const { type, ...fields } = body
  const service = getServiceClient()

  if (type === 'parameter') {
    const { parameter_name, required_value, specification_range, test_method, uom, is_mandatory } = fields
    if (typeof parameter_name !== 'string' || !parameter_name.trim() ||
        typeof required_value !== 'string' || !required_value.trim()) {
      return NextResponse.json({ error: 'Parameter name and required value are required.' }, { status: 400 })
    }
    const { data: existing, error: existingError } = await service.from('testing_orders')
      .select('id,status').eq('id', id).single()
    if (existingError || !existing) return NextResponse.json({ error: 'Testing order not found' }, { status: 404 })
    if (['QC Approved', 'Ready for Dispatch'].includes(existing.status)) {
      return NextResponse.json({ error: 'Test plan cannot be changed after QC approval.' }, { status: 409 })
    }
    const { data: current, error: listError } = await service.from('testing_parameters')
      .select('seq_no').eq('testing_order_id', id).order('seq_no', { ascending: false }).limit(1)
    if (listError) return NextResponse.json({ error: listError.message }, { status: 500 })
    const { data, error } = await service.from('testing_parameters').insert({
      testing_order_id: id, parameter_name: parameter_name.trim().slice(0, 200),
      required_value: required_value.trim().slice(0, 200),
      specification_range: typeof specification_range === 'string' ? specification_range.trim() : null,
      test_method: typeof test_method === 'string' ? test_method.trim() : null,
      uom: typeof uom === 'string' ? uom.trim() : null,
      is_mandatory: is_mandatory !== false,
      seq_no: (Number(current?.[0]?.seq_no) || 0) + 1,
      status: 'Pending',
    }).select().single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ parameter: data }, { status: 201 })
  }

  if (type === 'reading') {
    const paramId = fields.parameter_id
    if (typeof paramId !== 'string' || !paramId || typeof fields.actual_value !== 'string' || !fields.actual_value.trim()) {
      return NextResponse.json({ error: 'A test parameter and actual value are required.' }, { status: 400 })
    }
    const { data: linkedParam } = await service.from('testing_parameters')
      .select('id').eq('id', paramId).eq('testing_order_id', id).maybeSingle()
    if (!linkedParam) return NextResponse.json({ error: 'Parameter does not belong to this testing order.' }, { status: 400 })
    const { data, error } = await service
      .from('testing_readings')
      .insert({ ...fields, testing_order_id: id, created_by: user.id })
      .select().single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    // Update parameter status
    if (fields.parameter_id && fields.result) {
      await service.from('testing_parameters').update({ status: fields.result }).eq('id', fields.parameter_id)
    }
    return NextResponse.json({ reading: data }, { status: 201 })
  }

  if (type === 'defect') {
    const { data, error } = await service
      .from('testing_defects')
      .insert({ ...fields, testing_order_id: id })
      .select().single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ defect: data }, { status: 201 })
  }

  if (type === 'qc_item') {
    const { data, error } = await service
      .from('testing_qc_checklist')
      .insert({ ...fields, testing_order_id: id })
      .select().single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ qc_item: data }, { status: 201 })
  }

  return NextResponse.json({ error: 'Unknown type' }, { status: 400 })
}
