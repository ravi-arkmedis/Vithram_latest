import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

const TEXT_FIELDS = [
  'doc_no',
  'rev_no',
  'rev_date',
  'customer_name_address',
  'report_no',
  'report_date',
  'product',
  'call_date',
  'call_time',
  'called_by',
  'problem_before',
  'action_taken',
  'condition_after',
  'closing_date',
  'closing_time',
  'service_engineer_name',
  'customer_sign_name',
  'designation',
] as const

const BOOL_FIELDS = [
  'warranty_under',
  'warranty_post',
  'nature_complaint',
  'nature_service_install',
  'nature_amc',
  'nature_post_warranty',
] as const

// GET /api/service-reports — list all saved SER/R/02 Service Report forms,
// newest first
export async function GET(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const orderId = new URL(request.url).searchParams.get('orderId')

  let query = supabase.from('service_reports').select('*').order('created_at', { ascending: false })
  if (orderId === 'none') {
    query = query.is('order_id', null)
  } else if (orderId) {
    query = query.eq('order_id', orderId)
  }

  const { data, error } = await query

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ reports: data ?? [] })
}

// POST /api/service-reports — create a new SER/R/02 Service Report
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()

  const feedbackRatings = Array.isArray(body.feedback_ratings)
    ? (body.feedback_ratings as unknown[]).map((r: unknown) => {
        const row = (r ?? {}) as Record<string, unknown>
        return {
          question: String(row.question ?? ''),
          rating: String(row.rating ?? ''),
        }
      })
    : []

  const hasContent =
    String(body.customer_name_address ?? '').trim() !== '' ||
    String(body.report_no ?? '').trim() !== '' ||
    String(body.problem_before ?? '').trim() !== '' ||
    String(body.action_taken ?? '').trim() !== '' ||
    String(body.condition_after ?? '').trim() !== '' ||
    feedbackRatings.some((r) => r.rating.trim() !== '')

  if (!hasContent) {
    return NextResponse.json(
      { error: 'Fill in at least the customer or servicing details before saving.' },
      { status: 400 },
    )
  }

  const insertPayload: Record<string, unknown> = {
    created_by: user.id,
    feedback_ratings: feedbackRatings,
    order_id: body.orderId && body.orderId !== 'none' ? body.orderId : null,
  }

  for (const f of TEXT_FIELDS) {
    const v = body[f]
    insertPayload[f] = typeof v === 'string' && v.trim() !== '' ? v : null
  }
  for (const f of BOOL_FIELDS) {
    insertPayload[f] = Boolean(body[f])
  }

  const total = feedbackRatings.reduce((sum, r) => sum + (Number(r.rating) || 0), 0)
  insertPayload.feedback_total = String(total)

  // Keep the doc-control defaults even when left blank, matching the paper form.
  insertPayload.doc_no = insertPayload.doc_no || 'SER/R/02'
  insertPayload.rev_no = insertPayload.rev_no || '00'
  insertPayload.rev_date = insertPayload.rev_date || '01.12.2022'

  const { data, error } = await supabase
    .from('service_reports')
    .insert(insertPayload)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ report: data }, { status: 201 })
}
