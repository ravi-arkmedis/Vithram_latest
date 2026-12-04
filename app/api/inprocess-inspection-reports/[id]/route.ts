import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const HEADER_FIELDS = [
  'title',
  'doc_no',
  'rev_no',
  'rev_date',
  'date',
  'part_no_name',
  'production_qty',
  'jo_wo_ref_no',
  'shift',
  'tool_no_drawing_no',
  'accepted_qty',
  'operator_name',
  'machine_name_no',
  'process_name_no',
  'rejection_qty',
  'rework_qty',
  'inspection_result',
  'operator_sign',
  'production_ic_sign',
  'qc_ic_sign',
  'remarks',
] as const

const ROW_FIELDS = [
  'description',
  'drg_specification',
  'inspection_method',
  'first_off_1',
  'first_off_2',
  'obs_1',
  'obs_2',
  'obs_3',
  'obs_4',
  'obs_5',
  'obs_6',
  'obs_7',
  'obs_8',
  'obs_9',
  'obs_10',
] as const

const STATUS_VALUES = new Set(['', 'accepted', 'ca', 'rejected'])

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
    dimensional_rows: normaliseRows(body.dimensional_rows),
    visual_rows: normaliseRows(body.visual_rows),
  }
  for (const field of HEADER_FIELDS) {
    const value = body[field]
    updatePayload[field] = typeof value === 'string' && value.trim() !== '' ? value : null
  }
  updatePayload.status = STATUS_VALUES.has(body.status) ? body.status : ''

  const { data, error } = await supabase
    .from('inprocess_inspection_reports')
    .update(updatePayload)
    .eq('id', id)
    .eq('created_by', user.id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data })
}
