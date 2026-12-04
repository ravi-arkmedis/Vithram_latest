import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const HEADER_FIELDS = [
  'title',
  'grn_no',
  'grn_date',
  'supplier_name',
  'po_dc_no',
  'invoice_no_date',
  'remark',
  'received_by',
  'inspected_by',
  'approved_by',
  'status',
] as const

const ROW_FIELDS = ['process_description', 'uom', 'received_qty', 'accepted_qty', 'rej_new_qty', 'status'] as const

// GET /api/grn-documents — list all saved GRN forms, newest first
export async function GET(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const orderId = new URL(request.url).searchParams.get('orderId')

  let query = supabase.from('grn_document_forms').select('*').order('updated_at', { ascending: false })
  if (orderId === 'none') {
    query = query.is('order_id', null)
  } else if (orderId) {
    query = query.eq('order_id', orderId)
  }

  const { data, error } = await query

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ reports: data ?? [] })
}

// POST /api/grn-documents — create a new (initially blank) GRN draft that
// autosaves as the user fills it in. No placeholder/sample data is ever
// written here — every field starts empty.
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  const rows = Array.isArray(body.rows) ? body.rows : []

  const normalisedRows = rows.map((row: unknown) => {
    const r = (row ?? {}) as Record<string, unknown>
    const out: Record<string, string> = {}
    for (const f of ROW_FIELDS) out[f] = String(r[f] ?? '')
    return out
  })

  const insertPayload: Record<string, unknown> = {
    rows: normalisedRows,
    status: 'Draft',
    created_by: user.id,
    updated_by: user.id,
  }
  for (const f of HEADER_FIELDS) {
    const v = body[f]
    insertPayload[f] = typeof v === 'string' && v.trim() !== '' ? v : null
  }
  insertPayload.status = body.status === 'Saved' ? 'Saved' : 'Draft'
  insertPayload.order_id = body.orderId && body.orderId !== 'none' ? body.orderId : null

  const { data, error } = await supabase
    .from('grn_document_forms')
    .insert(insertPayload)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data }, { status: 201 })
}
