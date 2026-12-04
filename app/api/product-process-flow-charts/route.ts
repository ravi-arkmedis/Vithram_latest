import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const HEADER_FIELDS = [
  'title',
  'doc_no',
  'rev_no',
  'rev_date',
  'item_name',
  'item_no',
  'prepared_by',
  'approved_by',
] as const

const STEP_FIELDS = ['process_no', 'process_description'] as const

// GET /api/product-process-flow-charts — list all saved DES/D/05 Product
// Process Flow Chart forms, newest first
export async function GET(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const orderId = new URL(request.url).searchParams.get('orderId')

  let query = supabase
    .from('product_process_flow_chart_reports')
    .select('*')
    .order('created_at', { ascending: false })
  if (orderId === 'none') {
    query = query.is('order_id', null)
  } else if (orderId) {
    query = query.eq('order_id', orderId)
  }

  const { data, error } = await query

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ reports: data ?? [] })
}

// POST /api/product-process-flow-charts — create a new DES/D/05 Product
// Process Flow Chart form
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { steps } = body

  if (!Array.isArray(steps)) {
    return NextResponse.json({ error: 'steps must be an array' }, { status: 400 })
  }

  // Normalise the dynamic steps so only known fields reach the JSONB
  // column, and drop any completely blank steps the user left behind.
  const normalisedSteps = (steps as unknown[])
    .map((step: unknown) => {
      const s = (step ?? {}) as Record<string, unknown>
      const out: Record<string, string> = {}
      for (const f of STEP_FIELDS) out[f] = String(s[f] ?? '')
      return out
    })
    .filter((s) => Object.values(s).some((v) => v.trim() !== ''))

  if (normalisedSteps.length === 0) {
    return NextResponse.json(
      { error: 'Add at least one process step before saving.' },
      { status: 400 },
    )
  }

  const insertPayload: Record<string, unknown> = { steps: normalisedSteps, created_by: user.id }
  for (const f of HEADER_FIELDS) {
    const v = body[f]
    insertPayload[f] = typeof v === 'string' && v.trim() !== '' ? v : null
  }
  // Keep the doc-control defaults even when left blank, matching the paper form.
  insertPayload.doc_no = insertPayload.doc_no || 'DES/D/05'
  insertPayload.rev_no = insertPayload.rev_no || '00'
  insertPayload.rev_date = insertPayload.rev_date || '17.12.2022'
  insertPayload.order_id = body.orderId && body.orderId !== 'none' ? body.orderId : null

  const { data, error } = await supabase
    .from('product_process_flow_chart_reports')
    .insert(insertPayload)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data }, { status: 201 })
}
