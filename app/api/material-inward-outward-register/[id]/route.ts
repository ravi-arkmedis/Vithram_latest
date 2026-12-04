import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const HEADER_FIELDS = ['title', 'doc_no', 'rev_no', 'rev_date'] as const
const ROW_FIELDS = [
  'dc_po_number',
  'dc_po_date',
  'supplier_name',
  'item',
  'supply_quantity',
  'grn_number',
  'grn_date',
  'received_quantity',
  'invoice_ref',
  'invoice_date_ref',
  'dc_ref_1',
  'dc_ref_2',
  'status',
  'remarks',
] as const

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json()
  if (!Array.isArray(body.rows)) {
    return NextResponse.json({ error: 'rows must be an array' }, { status: 400 })
  }

  const rows = (body.rows as unknown[])
    .map((row) => {
      const source = (row ?? {}) as Record<string, unknown>
      return Object.fromEntries(ROW_FIELDS.map((field) => [field, String(source[field] ?? '')]))
    })
    .filter((row) => Object.values(row).some((value) => value.trim() !== ''))

  if (rows.length === 0) {
    return NextResponse.json({ error: 'Add at least one inward/outward entry before saving.' }, { status: 400 })
  }

  const updatePayload: Record<string, unknown> = { rows }
  for (const field of HEADER_FIELDS) {
    const value = body[field]
    updatePayload[field] = typeof value === 'string' && value.trim() !== '' ? value : null
  }

  const { data, error } = await supabase
    .from('material_inward_outward_registers')
    .update(updatePayload)
    .eq('id', id)
    .eq('created_by', user.id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data })
}
