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

  const rows = (body.rows as unknown[]).map((row) => {
    const source = (row ?? {}) as Record<string, unknown>
    return Object.fromEntries(ROW_FIELDS.map((field) => [field, String(source[field] ?? '')]))
  })

  const updatePayload: Record<string, unknown> = { rows }
  for (const field of HEADER_FIELDS) {
    const value = body[field]
    updatePayload[field] = typeof value === 'string' && value.trim() !== '' ? value : null
  }
  updatePayload.status = STATUS_VALUES.has(body.status) ? body.status : ''

  const { data, error } = await supabase
    .from('incoming_inspection_reports')
    .update(updatePayload)
    .eq('id', id)
    .eq('created_by', user.id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data })
}
