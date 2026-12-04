import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const HEADER_FIELDS = [
  'title',
  'sq_number',
  'sq_date',
  'enquiry_date',
  'delivery_date',
  'amendment',
  'enquiry_no',
  'no_of_items',
  'payment_terms',
  'total_amount',
  'supplier_name',
  'supplier_address',
  'supplier_contact_person',
  'supplier_contact_no',
  'supplier_email',
  'supplier_gstin',
  'buyer_name',
  'buyer_address',
  'buyer_contact_person',
  'buyer_contact_no',
  'buyer_email',
  'buyer_gstin',
  'buyer_place_of_supply',
  'buyer_kind_attention',
  'delivery_name',
  'delivery_address',
  'delivery_gstin',
  'sq_amount_words',
  'cgst_words',
  'sgst_words',
  'igst_total',
  'cess_total',
  'comments',
  'payment_terms_footer',
  'terms_and_conditions',
  'bank_name',
  'ac_name',
  'ac_number',
  'branch',
  'ifsc_code',
  'micr_code',
  'swift_code',
] as const

const ROW_FIELDS = [
  'description',
  'item_id',
  'hsn_code',
  'delivery_date',
  'quantity',
  'unit',
  'rate',
  'cgst_rate',
  'sgst_rate',
] as const

// GET /api/sales-quotations/[id] — fetch a single saved Sales Quotation
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data, error } = await supabase.from('sales_quotations').select('*').eq('id', id).maybeSingle()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'Sales quotation not found' }, { status: 404 })
  return NextResponse.json({ quotation: data })
}

// PATCH /api/sales-quotations/[id] — update an existing Sales Quotation
// (used both for editing the header/line-items and for linking an
// already-saved quotation to a generated order via `orderId`).
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const updatePayload: Record<string, unknown> = {}

  for (const f of HEADER_FIELDS) {
    if (typeof body[f] === 'string') {
      updatePayload[f] = body[f].trim() !== '' ? body[f] : null
    }
  }

  if (Array.isArray(body.rows)) {
    updatePayload.rows = (body.rows as unknown[])
      .map((row: unknown) => {
        const r = (row ?? {}) as Record<string, unknown>
        const out: Record<string, string> = {}
        for (const f of ROW_FIELDS) out[f] = String(r[f] ?? '')
        return out
      })
      .filter((r) => Object.values(r).some((v) => v.trim() !== ''))
  }

  if (typeof body.orderId === 'string') {
    updatePayload.order_id = body.orderId !== 'none' && body.orderId !== '' ? body.orderId : null
  }

  if (Object.keys(updatePayload).length === 0) {
    return NextResponse.json({ error: 'No fields to update.' }, { status: 400 })
  }

  const { data, error } = await supabase
    .from('sales_quotations')
    .update(updatePayload)
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ quotation: data })
}
