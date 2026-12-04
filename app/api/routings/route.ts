import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// POST /api/routings — create a routing header
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()

  const service = getServiceClient()
  const { data, error } = await service
    .from('routings')
    .insert({
      routing_code:  '',   // trigger will fill ROUT-XXXX
      product_code:  body.product_code?.trim() || null,
      product_id:    body.product_id || null,
      product_name:  body.product_name?.trim() || null,
      product_family: body.product_family?.trim() || null,
      revision:      body.revision?.trim() || null,
      routing_desc:  body.routing_desc?.trim() || null,
      effective_from: body.effective_from || null,
      effective_to:   body.effective_to || null,
      status:         body.status || 'Active',
      priority:       body.priority || 'Normal',
      notes:          body.notes?.trim() || null,
      created_by:     user.id,
      updated_by:     user.id,
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ routing: data, routing_id: data.id, routing_code: data.routing_code })
}

// GET /api/routings — list all routings
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const { data, error } = await service
    .from('routings')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ routings: data })
}

// PATCH /api/routings — update routing header
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.id) return NextResponse.json({ error: 'id is required' }, { status: 400 })

  const service = getServiceClient()
  const { id, ...fields } = body
  const { data, error } = await service
    .from('routings')
    .update({ ...fields, updated_by: user.id })
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ routing: data })
}
