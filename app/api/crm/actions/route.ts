import { NextResponse } from 'next/server'
import { dbError, isDate, isPrivileged, isUuid, requireCrm, str, todayIst } from '@/lib/crm/server'

type Row = Record<string, any>
const PRIORITIES = ['low', 'medium', 'high']
const STATUSES = ['pending', 'in_progress', 'completed']

// GET /api/crm/actions?view=mine|team&status=pending|in_progress|completed|overdue&source=&ownerId=&salesManagerId=&dueFrom=&dueTo=
export async function GET(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth

  const params = new URL(request.url).searchParams
  const view = params.get('view') === 'team' ? 'team' : 'mine'
  const status = str(params.get('status'))
  const source = str(params.get('source'))
  const ownerId = params.get('ownerId')
  const managerId = params.get('salesManagerId')
  const dueFrom = params.get('dueFrom')
  const dueTo = params.get('dueTo')
  const today = todayIst()

  let q = service.from('crm_action_points').select('*').order('due_date', { ascending: true, nullsFirst: false }).limit(1000)
  if (ctx.level === 'sales_manager') {
    q = q.or(`sales_manager_id.eq.${ctx.userId},owner_id.eq.${ctx.userId},created_by.eq.${ctx.userId}`)
  }
  if (view === 'mine') q = q.eq('owner_id', ctx.userId)
  if (isUuid(ownerId)) q = q.eq('owner_id', ownerId)
  if (isUuid(managerId) && ctx.level !== 'sales_manager') q = q.eq('sales_manager_id', managerId)
  if (source) q = q.eq('source', source)
  if (isDate(dueFrom)) q = q.gte('due_date', dueFrom)
  if (isDate(dueTo)) q = q.lte('due_date', dueTo)
  if (status === 'overdue') q = q.neq('status', 'completed').lt('due_date', today)
  else if (status && STATUSES.includes(status)) q = q.eq('status', status)

  const { data, error } = await q
  if (error) return dbError(error)

  const { data: profiles } = await service.from('profiles').select('id, name')
  const names: Record<string, string> = {}
  for (const p of profiles ?? []) names[p.id] = p.name
  const actions = ((data ?? []) as Row[]).map((a) => ({
    ...a,
    owner_name: names[a.owner_id] ?? '—',
    manager_name: names[a.sales_manager_id] ?? '—',
    overdue: a.status !== 'completed' && Boolean(a.due_date && a.due_date < today),
  }))
  return NextResponse.json({ actions })
}

// POST /api/crm/actions — add a standalone action point (e.g. from a review)
export async function POST(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth

  const body = await request.json().catch(() => ({}))
  const description = str(body.description)
  if (!description) return NextResponse.json({ error: 'Action description is required.' }, { status: 400 })

  const { data, error } = await service
    .from('crm_action_points')
    .insert({
      source: 'review',
      review_id: isUuid(body.review_id) ? body.review_id : null,
      customer_id: isUuid(body.customer_id) ? body.customer_id : null,
      distributor_id: isUuid(body.distributor_id) ? body.distributor_id : null,
      party_name: str(body.party_name),
      description,
      sales_manager_id: isPrivileged(ctx) && isUuid(body.sales_manager_id) ? body.sales_manager_id : ctx.userId,
      owner_id: isUuid(body.owner_id) ? body.owner_id : ctx.userId,
      due_date: isDate(body.due_date) ? body.due_date : null,
      priority: PRIORITIES.includes(body.priority) ? body.priority : 'medium',
      created_by: ctx.userId,
    })
    .select()
    .single()
  if (error) return dbError(error)
  return NextResponse.json({ action: data })
}

// PATCH /api/crm/actions — { id, status?, completion_remarks?, owner_id?, due_date?, priority?, description? }
export async function PATCH(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth

  const body = await request.json().catch(() => ({}))
  if (!isUuid(body.id)) return NextResponse.json({ error: 'Action id is required.' }, { status: 400 })

  const { data: action, error: fErr } = await service.from('crm_action_points').select('*').eq('id', body.id).maybeSingle()
  if (fErr) return dbError(fErr)
  if (!action) return NextResponse.json({ error: 'Action point not found.' }, { status: 404 })

  const involved = [action.owner_id, action.sales_manager_id, action.created_by].includes(ctx.userId)
  if (!isPrivileged(ctx) && !involved) return NextResponse.json({ error: 'You cannot change this action point.' }, { status: 403 })

  const patch: Row = { updated_at: new Date().toISOString() }
  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status)) return NextResponse.json({ error: 'Invalid status.' }, { status: 400 })
    patch.status = body.status
    if (body.status === 'completed') {
      const remarks = str(body.completion_remarks)
      if (!remarks) return NextResponse.json({ error: 'Completion remarks are required.' }, { status: 400 })
      patch.completion_remarks = remarks
      patch.completed_at = new Date().toISOString()
    } else {
      patch.completed_at = null
    }
  }
  if (isPrivileged(ctx) || action.created_by === ctx.userId) {
    if (body.description !== undefined && str(body.description)) patch.description = str(body.description)
    if (body.owner_id !== undefined && isUuid(body.owner_id)) patch.owner_id = body.owner_id
    if (body.due_date !== undefined) patch.due_date = isDate(body.due_date) ? body.due_date : null
    if (body.priority !== undefined && PRIORITIES.includes(body.priority)) patch.priority = body.priority
  }

  const { data, error } = await service.from('crm_action_points').update(patch).eq('id', body.id).select().single()
  if (error) return dbError(error)
  return NextResponse.json({ action: data })
}
