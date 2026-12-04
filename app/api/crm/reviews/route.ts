import { NextResponse } from 'next/server'
import { dbError, isDate, isPrivileged, isUuid, requireCrm, scopeManager, str, writeAudit } from '@/lib/crm/server'

type Row = Record<string, any>
const PRIORITIES = ['low', 'medium', 'high']

// GET /api/crm/reviews?type=weekly|monthly&salesManagerId=  — review history (newest first)
export async function GET(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth

  const params = new URL(request.url).searchParams
  const type = params.get('type') === 'monthly' ? 'monthly' : 'weekly'
  const sm = scopeManager(ctx, params.get('salesManagerId'))

  let q = service
    .from('crm_reviews')
    .select('*')
    .eq('review_type', type)
    .order('created_at', { ascending: false })
    .limit(100)
  if (ctx.level === 'sales_manager') q = q.eq('sales_manager_id', ctx.userId)
  else if (sm) q = q.eq('sales_manager_id', sm)
  const { data, error } = await q
  if (error) return dbError(error)

  const { data: profiles } = await service.from('profiles').select('id, name')
  const names: Record<string, string> = {}
  for (const p of profiles ?? []) names[p.id] = p.name
  const ids = ((data ?? []) as Row[]).map((r) => r.id)
  const { data: actionRows } = ids.length
    ? await service.from('crm_action_points').select('id, review_id, description, owner_id, due_date, status').in('review_id', ids)
    : { data: [] as Row[] }

  return NextResponse.json({
    reviews: ((data ?? []) as Row[]).map((r) => ({
      ...r,
      reviewer_name: names[r.created_by] ?? '—',
      manager_name: r.sales_manager_id ? (names[r.sales_manager_id] ?? '—') : 'Whole team',
      actions: ((actionRows ?? []) as Row[])
        .filter((a) => a.review_id === r.id)
        .map((a) => ({ ...a, owner_name: names[a.owner_id] ?? '—' })),
    })),
  })
}

// POST /api/crm/reviews — save a review. Each save is a NEW row, so history is never overwritten.
// Body: { review_type, period_start, period_end, sales_manager_id?, comments, shortfall_reasons?,
//         corrective_actions?, snapshot?, actions?: [{ description, owner_id, due_date, priority }] }
export async function POST(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth

  const body = await request.json().catch(() => ({}))
  const type = body.review_type === 'monthly' ? 'monthly' : 'weekly'
  if (!isDate(body.period_start) || !isDate(body.period_end)) {
    return NextResponse.json({ error: 'Review period is required.' }, { status: 400 })
  }
  const comments = str(body.comments)
  const shortfall = str(body.shortfall_reasons)
  const corrective = str(body.corrective_actions)
  if (!comments && !shortfall && !corrective) {
    return NextResponse.json({ error: 'Add review comments before saving.' }, { status: 400 })
  }

  const managerId =
    ctx.level === 'sales_manager' ? ctx.userId : isUuid(body.sales_manager_id) ? body.sales_manager_id : null

  const { data: review, error } = await service
    .from('crm_reviews')
    .insert({
      review_type: type,
      period_start: body.period_start,
      period_end: body.period_end,
      sales_manager_id: managerId,
      comments,
      shortfall_reasons: shortfall,
      corrective_actions: corrective,
      snapshot: body.snapshot ?? null,
      created_by: ctx.userId,
    })
    .select()
    .single()
  if (error) return dbError(error)
  await writeAudit(service, { entity: 'review', entityId: review.id, action: 'create', newData: { ...review, snapshot: undefined }, by: ctx.userId })

  // Only Management / Admin assign action points from a review.
  const actions = isPrivileged(ctx)
    ? (Array.isArray(body.actions) ? body.actions : []).filter((a: { description?: unknown }) => str(a?.description))
    : []
  if (actions.length > 0) {
    const { error: aErr } = await service.from('crm_action_points').insert(
      actions.map((a: Row) => ({
        source: 'review',
        review_id: review.id,
        description: str(a.description),
        sales_manager_id: managerId ?? (isUuid(a.owner_id) ? a.owner_id : null),
        owner_id: isUuid(a.owner_id) ? a.owner_id : managerId,
        due_date: isDate(a.due_date) ? a.due_date : null,
        priority: PRIORITIES.includes(a.priority) ? a.priority : 'medium',
        created_by: ctx.userId,
      })),
    )
    if (aErr) console.error('[v0] CRM review action insert failed:', aErr.message)
  }
  return NextResponse.json({ review })
}
