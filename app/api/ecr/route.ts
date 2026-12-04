import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

// GET /api/ecr — list all ECR (Engineering Change Request) reports newest first
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data, error } = await supabase
    .from('ecr_reports')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ reports: data })
}

// POST /api/ecr — create a new ECR report
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()

  const {
    ecr_no,
    ecr_date,
    ecr_raised_by,
    nature_of_change_request,
    product_family,
    product_size_variant,
    part_name,
    drawing_number_rev_no,
    item_code,
    type_of_request,
    request_description,
    ecr_approved_by,
    ecr_approved_date,
    ecn_to_be_generated_by,
  } = body

  if (!ecr_no) {
    return NextResponse.json({ error: 'ecr_no is required' }, { status: 400 })
  }

  const { data, error } = await supabase
    .from('ecr_reports')
    .insert({
      ecr_no,
      ecr_date: ecr_date || new Date().toISOString().split('T')[0],
      ecr_raised_by: ecr_raised_by || null,
      nature_of_change_request: nature_of_change_request || null,
      product_family: product_family || null,
      product_size_variant: product_size_variant || null,
      part_name: part_name || null,
      drawing_number_rev_no: drawing_number_rev_no || null,
      item_code: item_code || null,
      type_of_request: type_of_request || null,
      request_description: request_description || null,
      ecr_approved_by: ecr_approved_by || null,
      ecr_approved_date: ecr_approved_date || null,
      ecn_to_be_generated_by: ecn_to_be_generated_by || null,
      created_by: user.id,
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data }, { status: 201 })
}
