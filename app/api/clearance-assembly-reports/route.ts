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

// GET /api/clearance-assembly-reports — list all saved QCD/R/09 Clearance
// Recorded During Assembly forms, newest first
export async function GET(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const orderId = new URL(request.url).searchParams.get('orderId')

  let query = supabase.from('clearance_assembly_reports').select('*').order('created_at', { ascending: false })
  if (orderId === 'none') {
    query = query.is('order_id', null)
  } else if (orderId) {
    query = query.eq('order_id', orderId)
  }

  const { data, error } = await query

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ reports: data ?? [] })
}

// POST /api/clearance-assembly-reports — create a new QCD/R/09 Clearance
// Recorded During Assembly record
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()

  const insertPayload: Record<string, unknown> = {
    created_by: user.id,
  }
  for (const f of FIELDS) {
    const v = body[f]
    insertPayload[f] = typeof v === 'string' && v.trim() !== '' ? v : null
  }
  // Keep the doc-control defaults even when left blank, matching the paper form.
  insertPayload.doc_no = insertPayload.doc_no || 'QCD/R/09'
  insertPayload.rev_no = insertPayload.rev_no || '00'
  insertPayload.rev_date = insertPayload.rev_date || '22.12.2021'
  insertPayload.order_id = body.orderId && body.orderId !== 'none' ? body.orderId : null

  const { data, error } = await supabase
    .from('clearance_assembly_reports')
    .insert(insertPayload)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data }, { status: 201 })
}
