import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

// GET /api/complaints — list all complaints newest first
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data, error } = await supabase
    .from('customer_complaints')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ complaints: data })
}

// POST /api/complaints — create a new complaint
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()

  const {
    complaint_no,
    date,
    customer,
    order_id,
    order_number,
    product,
    pump_serial_no,
    complaint_type,
    severity,
    assigned_department,
    target_closure_date,
    warranty_status,
    description,
    initial_containment_action,
    evidence_file_path,
  } = body

  if (!complaint_no) {
    return NextResponse.json({ error: 'complaint_no is required' }, { status: 400 })
  }

  const { data, error } = await supabase
    .from('customer_complaints')
    .insert({
      complaint_no,
      date: date || new Date().toISOString().split('T')[0],
      customer: customer || null,
      order_id: order_id || null,
      order_number: order_number || null,
      product: product || null,
      pump_serial_no: pump_serial_no || null,
      complaint_type: complaint_type || null,
      severity: severity || null,
      assigned_department: assigned_department || null,
      target_closure_date: target_closure_date || null,
      warranty_status: warranty_status || null,
      description: description || null,
      initial_containment_action: initial_containment_action || null,
      evidence_file_path: evidence_file_path || null,
      status: 'Open',
      created_by: user.id,
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ complaint: data }, { status: 201 })
}
