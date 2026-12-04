import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const HEADER_FIELDS = [
  'title',
  'doc_no',
  'rev_no',
  'rev_date',
  'supplier_name',
  'process_name',
  'date',
  'part_no_drg_no',
  'dc_no_invoice_no',
  'dc_date_invoice_date',
  'part_name',
  'quantity_received',
  'sample_size',
  'inspected_by',
  'approved_by',
] as const

const ROW_FIELDS = [
  'parameters',
  'specification',
  'method_of_inspection',
  'obs_1',
  'obs_2',
  'obs_3',
  'obs_4',
  'obs_5',
  'remarks',
] as const

const STATUS_VALUES = new Set(['', 'accepted', 'rejected', 'conditionally_accepted'])

// GET /api/incoming-inspection-reports — list all saved QCD/R/02 Incoming
// Inspection Report forms, newest first
export async function GET(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const orderId = new URL(request.url).searchParams.get('orderId')

  let query = supabase.from('incoming_inspection_reports').select('*').order('created_at', { ascending: false })
  if (orderId === 'none') {
    query = query.is('order_id', null)
  } else if (orderId) {
    query = query.eq('order_id', orderId)
  }

  const { data, error } = await query

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ reports: data ?? [] })
}

// POST /api/incoming-inspection-reports — create a new QCD/R/02 Incoming
// Inspection Report
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { rows } = body

  if (!Array.isArray(rows)) {
    return NextResponse.json({ error: 'rows must be an array' }, { status: 400 })
  }

  const normalisedRows = (rows as unknown[]).map((row: unknown) => {
    const r = (row ?? {}) as Record<string, unknown>
    const out: Record<string, string> = {}
    for (const f of ROW_FIELDS) out[f] = String(r[f] ?? '')
    return out
  })

  const insertPayload: Record<string, unknown> = { rows: normalisedRows, created_by: user.id }
  for (const f of HEADER_FIELDS) {
    const v = body[f]
    insertPayload[f] = typeof v === 'string' && v.trim() !== '' ? v : null
  }
  insertPayload.status = STATUS_VALUES.has(body.status) ? body.status : ''
  // Keep the doc-control defaults even when left blank, matching the paper form.
  insertPayload.doc_no = insertPayload.doc_no || 'QCD/R/02'
  insertPayload.rev_no = insertPayload.rev_no || '00'
  insertPayload.rev_date = insertPayload.rev_date || '01.12.2022'
  insertPayload.order_id = body.orderId && body.orderId !== 'none' ? body.orderId : null

  const { data, error } = await supabase
    .from('incoming_inspection_reports')
    .insert(insertPayload)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data }, { status: 201 })
}
