import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const HEADER_FIELDS = ['title', 'customer_name', 'kind_attn', 'quote_no', 'enq_ref', 'prepared_by'] as const

const PUMP_FIELDS = [
  'pump_label',
  'service',
  'product',
  'flow_rate',
  'discharge_head',
  'viscosity',
  'product_temp',
  'suction',
  'ps_product',
  'moc',
  'pump_model',
  'impeller_type',
  'impeller_dia',
  'hsg_end_conn',
  'hsg_end_conn_size',
  'mech_seal_design',
  'mech_seal_faces',
  'elastomer',
  'motor_size',
  'geared_motor_specs',
  'accessories',
  'surface_finish',
  'mounting',
  'motor_cover',
  'scope_of_supply',
] as const

// GET /api/data-sheet-formats — list all saved Data Sheet Format forms, newest first
export async function GET(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const orderId = new URL(request.url).searchParams.get('orderId')

  let query = supabase.from('data_sheet_format_reports').select('*').order('created_at', { ascending: false })
  if (orderId === 'none') {
    query = query.is('order_id', null)
  } else if (orderId) {
    query = query.eq('order_id', orderId)
  }

  const { data, error } = await query

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ reports: data ?? [] })
}

// POST /api/data-sheet-formats — create a new Data Sheet Format form
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { pumps } = body

  if (!Array.isArray(pumps)) {
    return NextResponse.json({ error: 'pumps must be an array' }, { status: 400 })
  }

  const normalisedPumps = (pumps as unknown[])
    .map((pump: unknown) => {
      const p = (pump ?? {}) as Record<string, unknown>
      const out: Record<string, string> = {}
      for (const f of PUMP_FIELDS) out[f] = String(p[f] ?? '')
      return out
    })
    .filter((p) => Object.values(p).some((v) => v.trim() !== ''))

  if (normalisedPumps.length === 0) {
    return NextResponse.json(
      { error: 'Fill in at least one pump column before saving.' },
      { status: 400 },
    )
  }

  const insertPayload: Record<string, unknown> = { pumps: normalisedPumps, created_by: user.id }
  for (const f of HEADER_FIELDS) {
    const v = body[f]
    insertPayload[f] = typeof v === 'string' && v.trim() !== '' ? v : null
  }
  insertPayload.order_id = body.orderId && body.orderId !== 'none' ? body.orderId : null

  const { data, error } = await supabase
    .from('data_sheet_format_reports')
    .insert(insertPayload)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data }, { status: 201 })
}
