import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const ROW_FIELDS = [
  'entry_date',
  'operator_name',
  'customer_name',
  'part_name',
  'oc_po_no',
  'operation',
  'planned_qty',
  'produced_qty',
  'accepted_qty',
  'rejected_qty',
  'rework_qty',
  'running_time_hrs',
  'down_time_hrs',
  'reason',
  'remarks',
] as const

// GET /api/daily-production-plans — list all saved PRD/R/01 Daily Production
// Plan cum Report forms, newest first
export async function GET(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const orderId = new URL(request.url).searchParams.get('orderId')

  let query = supabase
    .from('daily_production_plan_reports')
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

// POST /api/daily-production-plans — create a new PRD/R/01 Daily Production
// Plan cum Report
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { title, doc_no, rev_no, rev_date, rows } = body

  if (!Array.isArray(rows)) {
    return NextResponse.json({ error: 'rows must be an array' }, { status: 400 })
  }

  // Normalise the dynamic rows so only known fields reach the JSONB column,
  // and drop any completely blank rows the user left behind.
  const normalisedRows = (rows as unknown[])
    .map((row: unknown) => {
      const r = (row ?? {}) as Record<string, unknown>
      const out: Record<string, string> = {}
      for (const f of ROW_FIELDS) out[f] = String(r[f] ?? '')
      return out
    })
    .filter((r) => Object.values(r).some((v) => v.trim() !== ''))

  if (normalisedRows.length === 0) {
    return NextResponse.json(
      { error: 'Add at least one production entry row before saving.' },
      { status: 400 },
    )
  }

  const { data, error } = await supabase
    .from('daily_production_plan_reports')
    .insert({
      title: title || null,
      doc_no: doc_no || 'PRD/R/01',
      rev_no: rev_no || '00',
      rev_date: rev_date || '01.12.2022',
      rows: normalisedRows,
      order_id: body.orderId && body.orderId !== 'none' ? body.orderId : null,
      created_by: user.id,
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data }, { status: 201 })
}
