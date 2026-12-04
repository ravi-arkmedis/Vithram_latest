import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const HEADER_FIELDS = [
  'title',
  'doc_no',
  'rev_no',
  'rev_date',
  'test_report_no',
  'report_date',
  'sd_no',
  'front_clearance',
  'pump_model',
  'back_clearance',
  'pump_sr_no',
  'impeller_diameter',
  'moc',
  'housing',
  'o_ring',
  'seal',
  'motor_sr_no',
  'full_closed_pressure',
  'hp_rpm',
  'inlet_pipe_size',
  'amps',
  'outlet_pipe_size',
  'seal_installed',
  'seal_initial_startup',
  'seal_while_running',
  'seal_switch_off',
  'seal_start_stop',
  'noise_level',
  'checked_by',
  'inspected_by',
] as const

const ROW_FIELDS = ['flow', 'pressure', 'current', 'r_phase', 'y_phase', 'b_phase', 'power'] as const

// GET /api/test-report-product1 — list all saved TST/R/01 Test Report -
// Product 1 forms, newest first
export async function GET(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const url = new URL(request.url)
  const orderId = url.searchParams.get('orderId')
  const productCode = url.searchParams.get('productCode')

  let query = supabase.from('test_report_product1').select('*').order('created_at', { ascending: false })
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

// POST /api/test-report-product1 — create a new TST/R/01 Test Report -
// Product 1
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { rows } = body

  if (!Array.isArray(rows)) {
    return NextResponse.json({ error: 'rows must be an array' }, { status: 400 })
  }

  // Normalise the dynamic readings rows so only known fields reach the
  // JSONB column, and drop any completely blank rows the user left behind.
  const normalisedRows = (rows as unknown[])
    .map((row: unknown) => {
      const r = (row ?? {}) as Record<string, unknown>
      const out: Record<string, string> = {}
      for (const f of ROW_FIELDS) out[f] = String(r[f] ?? '')
      return out
    })
    .filter((r) => Object.values(r).some((v) => v.trim() !== ''))

  const hasHeaderContent = HEADER_FIELDS.some((f) => {
    const v = body[f]
    return typeof v === 'string' && v.trim() !== ''
  })

  if (normalisedRows.length === 0 && !hasHeaderContent) {
    return NextResponse.json(
      { error: 'Fill in at least one field or performance reading before saving.' },
      { status: 400 },
    )
  }

  const insertPayload: Record<string, unknown> = { rows: normalisedRows, created_by: user.id }
  for (const f of HEADER_FIELDS) {
    const v = body[f]
    insertPayload[f] = typeof v === 'string' && v.trim() !== '' ? v : null
  }
  // Keep the doc-control defaults even when left blank, matching the paper form.
  insertPayload.doc_no = insertPayload.doc_no || 'TST/R/01'
  insertPayload.rev_no = insertPayload.rev_no || '00'
  insertPayload.rev_date = insertPayload.rev_date || '01.12.2022'
  insertPayload.order_id = body.orderId && body.orderId !== 'none' ? body.orderId : null
  insertPayload.product_code = typeof body.productCode === 'string' && body.productCode.trim() !== '' ? body.productCode : null
  insertPayload.product_name = typeof body.productName === 'string' && body.productName.trim() !== '' ? body.productName : null

  const { data, error } = await supabase
    .from('test_report_product1')
    .insert(insertPayload)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data }, { status: 201 })
}
