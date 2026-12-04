import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const HEADER_FIELDS = [
  'title',
  'doc_no',
  'rev_no',
  'rev_date',
  'customer_name',
  'product_name',
  'product_description',
  'review_date',
  'participants',
  'prepared_by_date',
  'verified_by_date',
] as const

const ROW_FIELDS = ['design_stage', 'details_reviewed', 'outcome'] as const

// GET /api/design-development-review — list all saved DES/R/05 Design &
// Development Review forms, newest first
export async function GET(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const orderId = new URL(request.url).searchParams.get('orderId')

  let query = supabase
    .from('design_development_review_reports')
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

// POST /api/design-development-review — create a new DES/R/05 Design &
// Development Review sheet
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { rows } = body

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
      { error: 'Add at least one review row before saving.' },
      { status: 400 },
    )
  }

  const insertPayload: Record<string, unknown> = { rows: normalisedRows, created_by: user.id }
  for (const f of HEADER_FIELDS) {
    const v = body[f]
    insertPayload[f] = typeof v === 'string' && v.trim() !== '' ? v : null
  }
  // Keep the doc-control defaults even when left blank, matching the paper form.
  insertPayload.doc_no = insertPayload.doc_no || 'DES/R/05'
  insertPayload.rev_no = insertPayload.rev_no || '00'
  insertPayload.rev_date = insertPayload.rev_date || '01.12.2022'
  insertPayload.order_id = body.orderId && body.orderId !== 'none' ? body.orderId : null

  const { data, error } = await supabase
    .from('design_development_review_reports')
    .insert(insertPayload)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data }, { status: 201 })
}
