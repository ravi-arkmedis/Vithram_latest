import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/wip/materials?session_id=xxx  OR  ?work_order_id=xxx
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const sessionId   = searchParams.get('session_id')
  const workOrderId = searchParams.get('work_order_id')

  const service = getServiceClient()
  let query = service
    .from('wip_material_consumptions')
    .select('*')
    .order('created_at', { ascending: true })

  if (sessionId)   query = query.eq('session_id', sessionId)
  if (workOrderId) query = query.eq('work_order_id', workOrderId)

  const { data, error } = await query
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ materials: data ?? [] })
}

// POST /api/wip/materials — add a consumption record
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.session_id || !body.work_order_id) {
    return NextResponse.json({ error: 'session_id and work_order_id are required' }, { status: 400 })
  }

  const service = getServiceClient()
  const { data, error } = await service
    .from('wip_material_consumptions')
    .insert({ ...body, created_by: user.id, updated_by: user.id })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ material: data })
}

// PATCH /api/wip/materials — update a consumption row
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.id) return NextResponse.json({ error: 'id is required' }, { status: 400 })

  const service = getServiceClient()
  const { id, ...fields } = body
  const { data, error } = await service
    .from('wip_material_consumptions')
    .update({ ...fields, updated_by: user.id })
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ material: data })
}
