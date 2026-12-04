import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// POST /api/gauge-equipment — create a new gauge / inspection equipment record
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const service = getServiceClient()

  if (!body.equipment_name?.trim()) {
    return NextResponse.json({ error: 'Equipment Name is required.' }, { status: 400 })
  }

  const { data, error } = await service
    .from('gauge_equipment_master')
    .insert({
      equipment_code: '',   // trigger will replace with GE-XXXX

      // 1. Identification & General Data
      equipment_name: body.equipment_name?.trim() || null,
      make:           body.make?.trim() || null,
      model:          body.model?.trim() || null,
      serial_number:  body.serial_number?.trim() || null,
      equipment_type: body.equipment_type || 'Measurement Equipment',

      // 2. Technical Parameters
      uom:                body.uom?.trim() || null,
      range_value:        body.range_value?.trim() || null,
      least_count:        body.least_count?.trim() || null,
      accuracy_tolerance: body.accuracy_tolerance?.trim() || null,
      location:           body.location?.trim() || null,

      // 3. Calibration & Quality Control Parameters
      calibration_frequency: body.calibration_frequency?.trim() || null,
      last_calibration_date: body.last_calibration_date || null,
      calibration_due_date:  body.calibration_due_date || null,
      calibration_standard:  body.calibration_standard?.trim() || null,
      status: body.status || 'Active',

      created_by: user.id,
      updated_by: user.id,
    })
    .select()
    .single()

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ equipment: data, equipment_code: data.equipment_code })
}

// GET /api/gauge-equipment — list all gauge / inspection equipment
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const { data, error } = await service
    .from('gauge_equipment_master')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ equipment: data })
}

// PATCH /api/gauge-equipment — partial update (e.g. status change)
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.id) return NextResponse.json({ error: 'id is required' }, { status: 400 })

  const service = getServiceClient()
  const { id, ...fields } = body
  const { data, error } = await service
    .from('gauge_equipment_master')
    .update({ ...fields, updated_by: user.id })
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ equipment: data })
}

// DELETE /api/gauge-equipment?id=xxx — delete a gauge / inspection equipment record
export async function DELETE(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const id = searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 })

  const service = getServiceClient()
  const { error } = await service.from('gauge_equipment_master').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
