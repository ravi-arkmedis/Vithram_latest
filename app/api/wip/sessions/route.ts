import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/wip/sessions?work_order_id=xxx&session_date=YYYY-MM-DD
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const workOrderId = searchParams.get('work_order_id')
  const sessionDate = searchParams.get('session_date')

  const service = getServiceClient()
  let query = service
    .from('wip_production_sessions')
    .select('*')
    .order('created_at', { ascending: false })

  if (workOrderId) query = query.eq('work_order_id', workOrderId)
  if (sessionDate) query = query.eq('session_date', sessionDate)

  const { data, error } = await query
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ sessions: data ?? [] })
}

// POST /api/wip/sessions — create a new session
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.work_order_id) return NextResponse.json({ error: 'work_order_id is required' }, { status: 400 })

  const service = getServiceClient()
  const { data, error } = await service
    .from('wip_production_sessions')
    .insert({ ...body, created_by: user.id, updated_by: user.id })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ session: data })
}
