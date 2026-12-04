import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

// GET /api/ecn — list all ECN (Engineering Change Note) reports newest first
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data, error } = await supabase
    .from('ecn_reports')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ reports: data })
}

// POST /api/ecn — create a new ECN report
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()

  const {
    doc_no,
    rev_no,
    rev_date,
    ecn_no,
    ecn_date,
    customer_name,
    project_no,
    project_description,
    customer_name_unit,
    part_drg_no,
    part_description,
    latest_amendment_level_date,
    reason_drawing_modification,
    decision_rows,
    action_plan_rows,
    authorized_signatory,
    signatory_date,
  } = body

  if (!ecn_no) {
    return NextResponse.json({ error: 'ecn_no is required' }, { status: 400 })
  }

  const { data, error } = await supabase
    .from('ecn_reports')
    .insert({
      doc_no: doc_no || 'DES/R/08',
      rev_no: rev_no || '00',
      rev_date: rev_date || '01.12.2022',
      ecn_no,
      ecn_date: ecn_date || new Date().toISOString().split('T')[0],
      customer_name: customer_name || null,
      project_no: project_no || null,
      project_description: project_description || null,
      customer_name_unit: customer_name_unit || null,
      part_drg_no: part_drg_no || null,
      part_description: part_description || null,
      latest_amendment_level_date: latest_amendment_level_date || null,
      reason_drawing_modification: reason_drawing_modification || null,
      // Dynamic row lists — see 060_ecn_dynamic_fields.sql. Each entry:
      // { action, present_status } / { activity, target_date, actual_date }
      decision_rows: Array.isArray(decision_rows) ? decision_rows : [],
      action_plan_rows: Array.isArray(action_plan_rows) ? action_plan_rows : [],
      authorized_signatory: authorized_signatory || null,
      signatory_date: signatory_date || null,
      created_by: user.id,
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data }, { status: 201 })
}
