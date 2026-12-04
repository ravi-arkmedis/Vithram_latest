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

// GET /api/grn-documents/[id] — fetch a single GRN form (for resuming a draft)
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const { data, error } = await supabase.from('grn_document_forms').select('*').eq('id', id).single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data })
}

// PATCH /api/grn-documents/[id] — partial update, used for both autosave
// (fired on every field change, debounced) and the explicit Save button.
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json().catch(() => ({}))

  const updatePayload: Record<string, unknown> = { updated_by: user.id }

  for (const f of HEADER_FIELDS) {
    if (f in body) {
      const v = body[f]
      updatePayload[f] = typeof v === 'string' && v.trim() !== '' ? v : null
    }
  }

  if (Array.isArray(body.rows)) {
    updatePayload.rows = body.rows.map((row: unknown) => {
      const r = (row ?? {}) as Record<string, unknown>
      const out: Record<string, string> = {}
      for (const f of ROW_FIELDS) out[f] = String(r[f] ?? '')
      return out
    })
  }

  if ('orderId' in body) {
    updatePayload.order_id = body.orderId && body.orderId !== 'none' ? body.orderId : null
  }

  const { data, error } = await supabase
    .from('grn_document_forms')
    .update(updatePayload)
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data })
}
