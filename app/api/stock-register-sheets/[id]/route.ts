import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const HEADER_FIELDS = [
  'title',
  'doc_no',
  'rev_no',
  'rev_date',
  'item_desc',
  'uom',
  'msl',
  'prepared_by',
  'reviewed_by',
  'approved_by',
] as const

const ROW_FIELDS = [
  'date',
  'opening_balance',
  'grn_no',
  'receipt_batch_no',
  'receipt_quantity',
  'issue_ref_no',
  'issue_quantity',
  'closing_balance',
  'sign',
  'remarks',
] as const

// PUT /api/stock-register-sheets/[id] — update an existing STR/R/01 Stock Register
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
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
      { error: 'Add at least one stock movement entry before saving.' },
      { status: 400 },
    )
  }

  const updatePayload: Record<string, unknown> = { rows: normalisedRows }
  for (const f of HEADER_FIELDS) {
    const v = body[f]
    updatePayload[f] = typeof v === 'string' && v.trim() !== '' ? v : null
  }
  updatePayload.doc_no = updatePayload.doc_no || 'STR/R/01'
  updatePayload.rev_no = updatePayload.rev_no || '00'
  updatePayload.rev_date = updatePayload.rev_date || '18.05.2023'

  const { data, error } = await supabase
    .from('stock_register_sheets')
    .update(updatePayload)
    .eq('id', id)
    .eq('created_by', user.id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data })
}
