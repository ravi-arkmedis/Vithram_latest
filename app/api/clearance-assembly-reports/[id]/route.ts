import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const FIELDS = [
  'title',
  'doc_no',
  'rev_no',
  'rev_date',
  'pump_model',
  'date',
  'pump_sr_no',
  'our_so_no',
  'cust_po_no',
  'side_clearance_top_left_motor_1',
  'side_clearance_top_left_motor_2',
  'side_clearance_top_right_motor_1',
  'side_clearance_top_right_motor_2',
  'side_clearance_bottom_left_motor_1',
  'side_clearance_bottom_left_motor_2',
  'side_clearance_bottom_right_motor_1',
  'side_clearance_bottom_right_motor_2',
  'top_rotor_a_center_side_1',
  'top_rotor_a_center_side_2',
  'bottom_rotor_b_center_side_1',
  'bottom_rotor_b_center_side_2',
  'mesh_clearance_1st',
  'mesh_clearance_2nd',
  'mesh_clearance_3rd',
  'front_clearance_top_rotor_a',
  'front_clearance_bottom_rotor_b',
  'back_clearance_top_rotor_a',
  'back_clearance_bottom_rotor_b',
  'shim_thickness_top_side',
  'shim_thickness_bottom_side',
  'height_block_length_motor_side',
  'height_block_length_pump_side',
  'height_block_shim_thickness_motor_side',
  'height_block_shim_thickness_pump_side',
  'remarks',
  'assembled_by',
  'inspected_by',
] as const

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json()

  const updatePayload: Record<string, unknown> = {}
  for (const field of FIELDS) {
    const value = body[field]
    updatePayload[field] = typeof value === 'string' && value.trim() !== '' ? value : null
  }

  const { data, error } = await supabase
    .from('clearance_assembly_reports')
    .update(updatePayload)
    .eq('id', id)
    .eq('created_by', user.id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data })
}
