import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const HEADER_FIELDS = [
  'title',
  'doc_no',
  'rev_no',
  'rev_date',
  'customer_name',
  'project_no',
  'project_date',
  'project_description',
] as const

// GET /api/design-development-planning — list all saved DES/R/02 Design &
// Development Planning forms, newest first
export async function GET(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const orderId = new URL(request.url).searchParams.get('orderId')

  let query = supabase
    .from('design_development_planning_reports')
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

// POST /api/design-development-planning — create a new DES/R/02 Design &
// Development Planning sheet
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { rows } = body

  if (!Array.isArray(rows)) {
    return NextResponse.json({ error: 'rows must be an array' }, { status: 400 })
  }

  // Normalise the dynamic activity rows: keep only activity/resp/weeks,
  // coerce weeks into { plan: boolean, act: boolean } per key, and drop
  // rows with no activity name.
  const normalisedRows = (rows as unknown[])
    .map((row: unknown) => {
      const r = (row ?? {}) as Record<string, unknown>
      const weeksIn = (r.weeks ?? {}) as Record<string, unknown>
      const weeksOut: Record<string, { plan: boolean; act: boolean }> = {}
      for (const [key, val] of Object.entries(weeksIn)) {
        const cell = (val ?? {}) as Record<string, unknown>
        weeksOut[key] = { plan: !!cell.plan, act: !!cell.act }
      }
      return {
        activity: String(r.activity ?? ''),
        resp: String(r.resp ?? ''),
        weeks: weeksOut,
      }
    })
    .filter((r) => r.activity.trim() !== '')

  if (normalisedRows.length === 0) {
    return NextResponse.json(
      { error: 'Add at least one activity before saving.' },
      { status: 400 },
    )
  }

  const insertPayload: Record<string, unknown> = { rows: normalisedRows, created_by: user.id }
  for (const f of HEADER_FIELDS) {
    const v = body[f]
    insertPayload[f] = typeof v === 'string' && v.trim() !== '' ? v : null
  }
  // Keep the doc-control defaults even when left blank, matching the paper form.
  insertPayload.doc_no = insertPayload.doc_no || 'DES/R/02'
  insertPayload.rev_no = insertPayload.rev_no || '00'
  insertPayload.rev_date = insertPayload.rev_date || '01.12.2022'
  insertPayload.order_id = body.orderId && body.orderId !== 'none' ? body.orderId : null

  const { data, error } = await supabase
    .from('design_development_planning_reports')
    .insert(insertPayload)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data }, { status: 201 })
}
