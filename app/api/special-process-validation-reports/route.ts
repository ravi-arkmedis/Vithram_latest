import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const HEADER_FIELDS = [
  'doc_no',
  'rev_no',
  'rev_date',
  'process_title',
  'location',
  'report_date',
  'process',
  'faculty',
  'component_description',
  'conclusion',
  'next_validation_date',
  'verified_by',
  'approved_by',
] as const

function sanitizeSection(section: unknown): {
  operator_label: string
  operator_value: string
  groups: { group_label: string; items: { label: string; value: string }[] }[]
} {
  const s = (section ?? {}) as Record<string, unknown>
  const groupsIn = Array.isArray(s.groups) ? s.groups : []
  const groups = groupsIn.map((g) => {
    const gg = (g ?? {}) as Record<string, unknown>
    const itemsIn = Array.isArray(gg.items) ? gg.items : []
    const items = itemsIn.map((it) => {
      const ii = (it ?? {}) as Record<string, unknown>
      return { label: String(ii.label ?? ''), value: String(ii.value ?? '') }
    })
    return { group_label: String(gg.group_label ?? ''), items }
  })
  return {
    operator_label: String(s.operator_label ?? ''),
    operator_value: String(s.operator_value ?? ''),
    groups,
  }
}

// GET /api/special-process-validation-reports — list all saved PRD/R/05
// Special Process Validation Report forms, newest first
export async function GET(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const orderId = new URL(request.url).searchParams.get('orderId')

  let query = supabase
    .from('special_process_validation_reports')
    .select('*')
    .order('created_at', { ascending: false })
  if (orderId === 'none') {
    query = query.is('order_id', null)
  } else if (orderId) {
    query = query.eq('order_id', orderId)
  }

  const { data, error } = await query

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ reports: data ?? [] })
}

// POST /api/special-process-validation-reports — create a new PRD/R/05
// Special Process Validation Report form
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()

  const section1 = sanitizeSection(body.section1)
  const section2 = sanitizeSection(body.section2)

  const hasAnyContent =
    [section1, section2].some(
      (s) =>
        s.operator_label.trim() !== '' ||
        s.operator_value.trim() !== '' ||
        s.groups.some(
          (g) => g.group_label.trim() !== '' || g.items.some((it) => it.label.trim() !== '' || it.value.trim() !== ''),
        ),
    ) ||
    HEADER_FIELDS.some((f) => typeof body[f] === 'string' && body[f].trim() !== '')

  if (!hasAnyContent) {
    return NextResponse.json(
      { error: 'Fill in at least one field before saving.' },
      { status: 400 },
    )
  }

  const insertPayload: Record<string, unknown> = { section1, section2, created_by: user.id }
  for (const f of HEADER_FIELDS) {
    const v = body[f]
    insertPayload[f] = typeof v === 'string' && v.trim() !== '' ? v : null
  }
  insertPayload.doc_no = insertPayload.doc_no || 'PRD/R/05'
  insertPayload.rev_no = insertPayload.rev_no || '00'
  insertPayload.order_id = body.orderId && body.orderId !== 'none' ? body.orderId : null

  const { data, error } = await supabase
    .from('special_process_validation_reports')
    .insert(insertPayload)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data }, { status: 201 })
}
