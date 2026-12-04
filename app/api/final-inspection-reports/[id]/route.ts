import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const HEADER_FIELDS = [
  'title',
  'doc_no',
  'rev_no',
  'rev_date',
  'customer',
  'po_oc_no',
  'inv_no',
  'part_name',
  'part_no',
  'inv_date',
  'date_of_inspection',
  'sample_size',
  'nc_accepted_qty',
  'nc_rejected_qty',
  'nc_rework_qty',
  'inspector_sign',
  'approval_sign',
  'remarks',
] as const

const ROW_FIELDS = [
  'parameter',
  'specification',
  'method',
  'obs_1',
  'obs_2',
  'obs_3',
  'obs_4',
  'obs_5',
  'result',
] as const

const RESULT_STATUS_VALUES = new Set(['', 'accepted', 'rejected', 'suspected'])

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
  updatePayload.result_status = RESULT_STATUS_VALUES.has(body.result_status) ? body.result_status : ''

  const { data, error } = await supabase
    .from('final_inspection_reports')
    .update(updatePayload)
    .eq('id', id)
    .eq('created_by', user.id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data })
}
