import { NextResponse } from 'next/server'
import { dbError, isDate, isUuid, monthPeriod, num, requireCrm, scopeManager, str } from '@/lib/crm/server'

type Row = Record<string, any>
const PRIORITIES = ['low', 'medium', 'high']

// GET /api/crm/discussions?month=&salesManagerId=&distributorId=
export async function GET(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth

  const params = new URL(request.url).searchParams
  const period = monthPeriod(params.get('month'))
  const sm = scopeManager(ctx, params.get('salesManagerId'))
  const distributorId = params.get('distributorId')

  let q = service
    .from('crm_distributor_discussions')
    .select('*, distributor:crm_distributors(name, region)')
    .gte('discussion_date', period.start)
    .lt('discussion_date', period.end)
    .order('discussion_date', { ascending: false })
  if (sm) q = q.eq('sales_manager_id', sm)
  if (isUuid(distributorId)) q = q.eq('distributor_id', distributorId)
  const { data, error } = await q
  if (error) return dbError(error)

  const { data: profiles } = await service.from('profiles').select('id, name')
  const names: Record<string, string> = {}
  for (const p of profiles ?? []) names[p.id] = p.name
  return NextResponse.json({
    discussions: ((data ?? []) as Row[]).map((d) => ({
      ...d,
      party: d.distributor?.name ?? '—',
      manager_name: names[d.sales_manager_id] ?? '—',
    })),
  })
}

// POST /api/crm/discussions — record (or plan) a distributor discussion.
// If `id` is supplied the existing planned discussion is completed instead of creating a new row.
export async function POST(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth

  const body = await request.json().catch(() => ({}))
  if (!isUuid(body.distributor_id)) return NextResponse.json({ error: 'Select a distributor.' }, { status: 400 })
  if (!isDate(body.discussion_date)) return NextResponse.json({ error: 'Discussion date is required.' }, { status: 400 })

  const { data: dist, error: dErr } = await service.from('crm_distributors').select('*').eq('id', body.distributor_id).maybeSingle()
  if (dErr) return dbError(dErr)
  if (!dist) return NextResponse.json({ error: 'Distributor not found.' }, { status: 404 })
  if (ctx.level === 'sales_manager' && dist.assigned_sales_manager_id !== ctx.userId) {
    return NextResponse.json({ error: 'This distributor is not assigned to you.' }, { status: 403 })
  }
  const managerId = dist.assigned_sales_manager_id ?? ctx.userId
  const status = body.status === 'planned' ? 'planned' : 'completed'
  const nextDate = isDate(body.next_discussion_date) ? body.next_discussion_date : null

  const fields = {
    distributor_id: dist.id,
    sales_manager_id: managerId,
    discussion_date: body.discussion_date,
    status,
    previous_week_sales: Math.max(0, num(body.previous_week_sales)),
    current_orders: Math.max(0, num(body.current_orders)),
    pending_requirements: str(body.pending_requirements),
    market_feedback: str(body.market_feedback),
    competitor_info: str(body.competitor_info),
    expected_business: Math.max(0, num(body.expected_business)),
    summary: str(body.summary),
    next_discussion_date: nextDate,
    updated_at: new Date().toISOString(),
  }

  let discussion: Row
  if (isUuid(body.id)) {
    const { data, error } = await service.from('crm_distributor_discussions').update(fields).eq('id', body.id).select().single()
    if (error) return dbError(error)
    discussion = data
  } else {
    const { data, error } = await service
      .from('crm_distributor_discussions')
      .insert({ ...fields, created_by: ctx.userId })
      .select()
      .single()
    if (error) return dbError(error)
    discussion = data
  }

  if (status === 'completed') {
    const actions = (Array.isArray(body.actions) ? body.actions : []).filter((a: { description?: unknown }) => str(a?.description))
    if (actions.length > 0) {
      const { error: aErr } = await service.from('crm_action_points').insert(
        actions.map((a: Row) => ({
          source: 'discussion',
          discussion_id: discussion.id,
          distributor_id: dist.id,
          party_name: dist.name,
          description: str(a.description),
          sales_manager_id: managerId,
          owner_id: isUuid(a.owner_id) ? a.owner_id : managerId,
          due_date: isDate(a.due_date) ? a.due_date : null,
          priority: PRIORITIES.includes(a.priority) ? a.priority : 'medium',
          created_by: ctx.userId,
        })),
      )
      if (aErr) console.error('[v0] CRM discussion action insert failed:', aErr.message)
    }

    // Schedule the follow-up discussion as a planned entry (once per distributor + date).
    if (nextDate) {
      const { data: exists } = await service
        .from('crm_distributor_discussions')
        .select('id')
        .eq('distributor_id', dist.id)
        .eq('discussion_date', nextDate)
        .maybeSingle()
      if (!exists) {
        await service.from('crm_distributor_discussions').insert({
          distributor_id: dist.id,
          sales_manager_id: managerId,
          discussion_date: nextDate,
          status: 'planned',
          created_by: ctx.userId,
        })
      }
    }
  }

  return NextResponse.json({ discussion })
}
