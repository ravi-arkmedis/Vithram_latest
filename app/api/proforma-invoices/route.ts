import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const HEADER_FIELDS = [
  'title',
  'pi_no',
  'customer_name',
  'customer_address',
  'customer_gstin',
  'ship_to_name',
  'ship_to_address',
  'ship_to_gstin',
  'cust_po_no',
  'order_confn_no',
  'mode_of_transport',
  'payment_terms',
  'invoice_note',
  'packing_charges',
  'freight_charges',
  'cgst_rate',
  'sgst_rate',
  'igst_rate',
  'round_off',
  'advance_received',
  'bank_account_name',
  'bank_account_no',
  'bank_ifsc',
  'bank_name',
  'bank_branch',
  'rupees_in_words',
  'prepared_by',
] as const

const ROW_FIELDS = ['item_description', 'item_code', 'qty', 'unit_rate'] as const

// GET /api/proforma-invoices — list all saved Proforma Invoice forms, newest first
export async function GET(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const orderId = new URL(request.url).searchParams.get('orderId')

  let query = supabase.from('proforma_invoice_reports').select('*').order('created_at', { ascending: false })
  if (orderId === 'none') {
    query = query.is('order_id', null)
  } else if (orderId) {
    query = query.eq('order_id', orderId)
  }

  const { data, error } = await query

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ reports: data ?? [] })
}

// POST /api/proforma-invoices — create a new Proforma Invoice form
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { rows } = body

  if (!Array.isArray(rows)) {
    return NextResponse.json({ error: 'rows must be an array' }, { status: 400 })
  }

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
      { error: 'Add at least one item row before saving.' },
      { status: 400 },
    )
  }

  const insertPayload: Record<string, unknown> = { rows: normalisedRows, created_by: user.id }
  for (const f of HEADER_FIELDS) {
    const v = body[f]
    insertPayload[f] = typeof v === 'string' && v.trim() !== '' ? v : null
  }
  insertPayload.order_id = body.orderId && body.orderId !== 'none' ? body.orderId : null

  const { data, error } = await supabase
    .from('proforma_invoice_reports')
    .insert(insertPayload)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data }, { status: 201 })
}
