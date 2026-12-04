import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const HEADER_FIELDS = [
  'title',
  'doc_no',
  'rev_no',
  'rev_date',
  'date',
  'part_no_name',
  'production_qty',
  'jo_wo_ref_no',
  'shift',
  'tool_no_drawing_no',
  'accepted_qty',
  'operator_name',
  'machine_name_no',
  'process_name_no',
  'rejection_qty',
  'rework_qty',
  'inspection_result',
  'operator_sign',
  'production_ic_sign',
  'qc_ic_sign',
  'remarks',
] as const

const ROW_FIELDS = [
  'description',
  'drg_specification',
  'inspection_method',
  'first_off_1',
  'first_off_2',
  'obs_1',
  'obs_2',
  'obs_3',
  'obs_4',
  'obs_5',
  'obs_6',
  'obs_7',
  'obs_8',
  'obs_9',
  'obs_10',
] as const

const STATUS_VALUES = new Set(['', 'accepted', 'ca', 'rejected'])

function normaliseRows(rows: unknown): Record<string, string>[] {
  if (!Array.isArray(rows)) return []
  return rows.map((row) => {
    const source = (row ?? {}) as Record<string, unknown>
    return Object.fromEntries(ROW_FIELDS.map((field) => [field, String(source[field] ?? '')]))
  })
}

// GET /api/inprocess-inspection-reports — list all saved QCD/R/03 Inprocess
// Inspection Report forms, newest first
export async function GET(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const orderId = new URL(request.url).searchParams.get('orderId')

  let query = supabase.from('inprocess_inspection_reports').select('*').order('created_at', { ascending: false })
  if (orderId === 'none') {
    query = query.is('order_id', null)
  } else if (orderId) {
    query = query.eq('order_id', orderId)
  }

  const { data, error } = await query

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ reports: data ?? [] })
}

// POST /api/inprocess-inspection-reports — create a new QCD/R/03 Inprocess
// Inspection Report
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()

  const dimensionalRows = normaliseRows(body.dimensional_rows)
  const visualRows = normaliseRows(body.visual_rows)

  const insertPayload: Record<string, unknown> = {
    dimensional_rows: dimensionalRows,
    visual_rows: visualRows,
    created_by: user.id,
  }
  for (const f of HEADER_FIELDS) {
    const v = body[f]
    insertPayload[f] = typeof v === 'string' && v.trim() !== '' ? v : null
  }
  insertPayload.status = STATUS_VALUES.has(body.status) ? body.status : ''
  // Keep the doc-control defaults even when left blank, matching the paper form.
  insertPayload.doc_no = insertPayload.doc_no || 'QCD/R/03'
  insertPayload.rev_no = insertPayload.rev_no || '00'
  insertPayload.rev_date = insertPayload.rev_date || '01.12.2022'
  insertPayload.order_id = body.orderId && body.orderId !== 'none' ? body.orderId : null

  const { data, error } = await supabase
    .from('inprocess_inspection_reports')
    .insert(insertPayload)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data }, { status: 201 })
}
