import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

// GET /api/work-order-forms — list all saved "PLAN-R-02 Work Order" forms, newest first
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data, error } = await supabase
    .from('plan_work_orders')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ forms: data ?? [] })
}

// POST /api/work-order-forms — create a new "PLAN-R-02 Work Order" form
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const {
    doc_no, rev_no, rev_date,
    work_order_no, wo_date, product_description,
    customer_po_no, customer_po_date, customer_name,
    req_date, req_qty, dc_inv_no, dc_inv_date,
    machine_sl_no, customer_requirements, process_explanation,
    issued_by, received_by,
  } = body

  if (!work_order_no || typeof work_order_no !== 'string' || !work_order_no.trim()) {
    return NextResponse.json({ error: 'Work Order No is required' }, { status: 400 })
  }

  const { data, error } = await supabase
    .from('plan_work_orders')
    .insert({
      doc_no: doc_no || 'PLN/R/02',
      rev_no: rev_no || '00',
      rev_date: rev_date || '01.12.2022',
      work_order_no: work_order_no.trim(),
      wo_date: wo_date || null,
      product_description: product_description || null,
      customer_po_no: customer_po_no || null,
      customer_po_date: customer_po_date || null,
      customer_name: customer_name || null,
      req_date: req_date || null,
      req_qty: req_qty || null,
      dc_inv_no: dc_inv_no || null,
      dc_inv_date: dc_inv_date || null,
      machine_sl_no: machine_sl_no || null,
      customer_requirements: customer_requirements || null,
      process_explanation: process_explanation || null,
      issued_by: issued_by || null,
      received_by: received_by || null,
      created_by: user.id,
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ form: data }, { status: 201 })
}
