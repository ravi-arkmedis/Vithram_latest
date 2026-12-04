import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/gauge-equipment/[id] — fetch a single equipment record by id
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const service = getServiceClient()
  const { data, error } = await service
    .from('gauge_equipment_master')
    .select('*')
    .eq('id', id)
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: error.code === 'PGRST116' ? 404 : 500 })
  return NextResponse.json({ equipment: data })
}

// PUT /api/gauge-equipment/[id] — full update of an equipment record
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json()
  const service = getServiceClient()

  if (!body.equipment_name?.trim()) {
    return NextResponse.json({ error: 'Equipment Name is required.' }, { status: 400 })
  }

  const { data, error } = await service
    .from('gauge_equipment_master')
    .update({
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

      updated_by: user.id,
    })
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ equipment: data, equipment_code: data.equipment_code })
}
