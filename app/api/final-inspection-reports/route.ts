import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const HEADER_FIELDS = [
  'title',
  'doc_no',
  'rev_no',
  'rev_date',
  'customer',
  'po_oc_no',
  'inv_no',
  'part_name',
  'part_no',
  'inv_date',
  'date_of_inspection',
  'sample_size',
  'nc_accepted_qty',
  'nc_rejected_qty',
  'nc_rework_qty',
  'inspector_sign',
  'approval_sign',
  'remarks',
] as const

const ROW_FIELDS = [
  'parameter',
  'specification',
  'method',
  'obs_1',
  'obs_2',
  'obs_3',
  'obs_4',
  'obs_5',
  'result',
] as const

const RESULT_STATUS_VALUES = new Set(['', 'accepted', 'rejected', 'suspected'])

function normaliseRows(rows: unknown): Record<string, string>[] {
  if (!Array.isArray(rows)) return []
  return rows.map((row) => {
    const source = (row ?? {}) as Record<string, unknown>
    return Object.fromEntries(ROW_FIELDS.map((field) => [field, String(source[field] ?? '')]))
  })
}

// GET /api/final-inspection-reports — list all saved QCD/R/04 Final
// Inspection Report forms, newest first
export async function GET(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const orderId = new URL(request.url).searchParams.get('orderId')

  let query = supabase.from('final_inspection_reports').select('*').order('created_at', { ascending: false })
  if (orderId === 'none') {
    query = query.is('order_id', null)
  } else if (orderId) {
    query = query.eq('order_id', orderId)
  }

  const { data, error } = await query

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ reports: data ?? [] })
}

// POST /api/final-inspection-reports — create a new QCD/R/04 Final
// Inspection Report
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()

  const insertPayload: Record<string, unknown> = {
    dimensional_rows: normaliseRows(body.dimensional_rows),
    visual_rows: normaliseRows(body.visual_rows),
    created_by: user.id,
  }
  for (const f of HEADER_FIELDS) {
    const v = body[f]
    insertPayload[f] = typeof v === 'string' && v.trim() !== '' ? v : null
  }
  insertPayload.result_status = RESULT_STATUS_VALUES.has(body.result_status) ? body.result_status : ''
  // Keep the doc-control defaults even when left blank, matching the paper form.
  insertPayload.doc_no = insertPayload.doc_no || 'QCD/R/04'
  insertPayload.rev_no = insertPayload.rev_no || '00'
  insertPayload.rev_date = insertPayload.rev_date || '01.12.2022'
  insertPayload.order_id = body.orderId && body.orderId !== 'none' ? body.orderId : null

  const { data, error } = await supabase
    .from('final_inspection_reports')
    .insert(insertPayload)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data }, { status: 201 })
}
