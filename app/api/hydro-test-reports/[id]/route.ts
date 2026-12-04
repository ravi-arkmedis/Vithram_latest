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

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json()

  const updatePayload: Record<string, unknown> = {
    rows: normaliseRows(body.rows),
  }
  for (const field of HEADER_FIELDS) {
    const value = body[field]
    updatePayload[field] = typeof value === 'string' && value.trim() !== '' ? value : null
  }
  if ('productCode' in body) {
    updatePayload.product_code = typeof body.productCode === 'string' && body.productCode.trim() !== '' ? body.productCode : null
  }
  if ('productName' in body) {
    updatePayload.product_name = typeof body.productName === 'string' && body.productName.trim() !== '' ? body.productName : null
  }

  const { data, error } = await supabase
    .from('hydro_test_report_sheets')
    .update(updatePayload)
    .eq('id', id)
    .eq('created_by', user.id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data })
}
