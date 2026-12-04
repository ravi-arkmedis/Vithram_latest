import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const HEADER_FIELDS = [
  'title',
  'doc_no',
  'rev_no',
  'rev_date',
  'pump_model',
  'pump_type',
  'total_qty',
  'inspected_qty',
  'spec',
  'time_duration_spec',
  'remarks',
  'special',
  'tested_by',
] as const

const ROW_FIELDS = ['pressure_bar', 'time_duration', 'remarks'] as const

function normaliseRows(rows: unknown): Record<string, string>[] {
  if (!Array.isArray(rows)) return []
  return rows.map((row) => {
    const source = (row ?? {}) as Record<string, unknown>
    return Object.fromEntries(ROW_FIELDS.map((field) => [field, String(source[field] ?? '')]))
  })
}

// GET /api/hydro-test-reports — list all saved TST/R/02 Hydro Test Report
// forms, newest first
export async function GET(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const url = new URL(request.url)
  const orderId = url.searchParams.get('orderId')
  const productCode = url.searchParams.get('productCode')

  let query = supabase.from('hydro_test_report_sheets').select('*').order('created_at', { ascending: false })
  if (orderId === 'none') {
    query = query.is('order_id', null)
  } else if (orderId) {
    query = query.eq('order_id', orderId)
  }
  // Only applied when the caller (Product Testing page) passes it — the
  // existing Documents tab never sends productCode, so its behavior is
  // unchanged.
  if (productCode) {
    query = query.eq('product_code', productCode)
  }

  const { data, error } = await query

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ reports: data ?? [] })
}

// POST /api/hydro-test-reports — create a new TST/R/02 Hydro Test Report
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()

  const insertPayload: Record<string, unknown> = {
    rows: normaliseRows(body.rows),
    created_by: user.id,
  }
  for (const f of HEADER_FIELDS) {
    const v = body[f]
    insertPayload[f] = typeof v === 'string' && v.trim() !== '' ? v : null
  }
  // Keep the doc-control defaults even when left blank, matching the paper form.
  insertPayload.doc_no = insertPayload.doc_no || 'TST/R/02'
  insertPayload.rev_no = insertPayload.rev_no || '00'
  insertPayload.rev_date = insertPayload.rev_date || '01.12.2022'
  insertPayload.order_id = body.orderId && body.orderId !== 'none' ? body.orderId : null
  insertPayload.product_code = typeof body.productCode === 'string' && body.productCode.trim() !== '' ? body.productCode : null
  insertPayload.product_name = typeof body.productName === 'string' && body.productName.trim() !== '' ? body.productName : null

  const { data, error } = await supabase
    .from('hydro_test_report_sheets')
    .insert(insertPayload)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data }, { status: 201 })
}
