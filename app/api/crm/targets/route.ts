import { NextResponse } from 'next/server'
import { dbError, isPrivileged, isUuid, monthPeriod, num, requireCrm, writeAudit } from '@/lib/crm/server'

type Row = Record<string, any>

const optInt = (v: unknown): number | null => {
  if (v === '' || v === null || v === undefined) return null
  const n = Math.round(num(v))
  return n >= 0 ? n : null
}

// GET /api/crm/targets?month=YYYY-MM&history=<id>
export async function GET(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth

  const params = new URL(request.url).searchParams
  const historyId = params.get('history')
  if (isUuid(historyId)) {
    if (!isPrivileged(ctx)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    const { data, error } = await service
      .from('crm_audit_log')
      .select('*')
      .eq('entity', 'target')
      .eq('entity_id', historyId)
      .order('changed_at', { ascending: false })
    if (error) return dbError(error)
    const { data: profiles } = await service.from('profiles').select('id, name')
    const names: Record<string, string> = {}
    for (const p of profiles ?? []) names[p.id] = p.name
    return NextResponse.json({ history: ((data ?? []) as Row[]).map((h) => ({ ...h, changed_by_name: names[h.changed_by] ?? '—' })) })
  }

  const period = monthPeriod(params.get('month'))
  const { data, error } = await service
    .from('crm_targets')
    .select('*, product:product_master(product_code, product_name), distributor:crm_distributors(name, assigned_sales_manager_id)')
    .eq('month', period.start)
  if (error) return dbError(error)

  let rows = (data ?? []) as Row[]
  if (ctx.level === 'sales_manager') {
    rows = rows.filter(
      (t) =>
        (t.target_type === 'sales_manager' && t.sales_manager_id === ctx.userId) ||
        (t.target_type === 'distributor' && t.distributor?.assigned_sales_manager_id === ctx.userId),
    )
  }
  const { data: profiles } = await service.from('profiles').select('id, name')
  const names: Record<string, string> = {}
  for (const p of profiles ?? []) names[p.id] = p.name
  return NextResponse.json({
    targets: rows.map((t) => ({ ...t, manager_name: names[t.sales_manager_id] ?? null, distributor_name: t.distributor?.name ?? null })),
  })
}

// POST /api/crm/targets — create or update (upsert by month + type + owner + product). Admin / Management only.
export async function POST(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth
  if (!isPrivileged(ctx)) return NextResponse.json({ error: 'Only Management or Admin can set targets.' }, { status: 403 })

  const body = await request.json().catch(() => ({}))
  const period = monthPeriod(body.month)
  const type = body.target_type
  if (!['sales_manager', 'distributor', 'channel'].includes(type)) {
    return NextResponse.json({ error: 'Invalid target type.' }, { status: 400 })
  }
  const amount = num(body.amount)
  if (amount < 0) return NextResponse.json({ error: 'Target amount cannot be negative.' }, { status: 400 })

  const key = {
    sales_manager_id: type === 'sales_manager' && isUuid(body.sales_manager_id) ? body.sales_manager_id : null,
    distributor_id: type === 'distributor' && isUuid(body.distributor_id) ? body.distributor_id : null,
    channel: type === 'channel' && ['direct', 'distributor'].includes(body.channel) ? body.channel : null,
    product_id: isUuid(body.product_id) ? body.product_id : null,
  }
  if (type === 'sales_manager' && !key.sales_manager_id) return NextResponse.json({ error: 'Select a sales manager.' }, { status: 400 })
  if (type === 'distributor' && !key.distributor_id) return NextResponse.json({ error: 'Select a distributor.' }, { status: 400 })
  if (type === 'channel' && !key.channel) return NextResponse.json({ error: 'Select a channel.' }, { status: 400 })

  let find = service.from('crm_targets').select('*').eq('month', period.start).eq('target_type', type)
  for (const [col, val] of Object.entries(key)) find = val === null ? find.is(col, null) : find.eq(col, val)
  const { data: existing, error: findErr } = await find.maybeSingle()
  if (findErr) return dbError(findErr)

  const values = {
    amount,
    visits_target: type === 'sales_manager' ? optInt(body.visits_target) : null,
    opportunities_target: type === 'sales_manager' ? optInt(body.opportunities_target) : null,
    orders_target: type === 'sales_manager' ? optInt(body.orders_target) : null,
    updated_by: ctx.userId,
    updated_at: new Date().toISOString(),
  }

  if (existing) {
    const { data, error } = await service.from('crm_targets').update(values).eq('id', existing.id).select().single()
    if (error) return dbError(error)
    await writeAudit(service, { entity: 'target', entityId: data.id, action: 'update', oldData: existing, newData: data, by: ctx.userId })
    return NextResponse.json({ target: data })
  }
  const { data, error } = await service
    .from('crm_targets')
    .insert({ month: period.start, target_type: type, ...key, ...values })
    .select()
    .single()
  if (error) return dbError(error)
  await writeAudit(service, { entity: 'target', entityId: data.id, action: 'create', newData: data, by: ctx.userId })
  return NextResponse.json({ target: data })
}

// DELETE /api/crm/targets?id=<uuid>
export async function DELETE(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth
  if (!isPrivileged(ctx)) return NextResponse.json({ error: 'Only Management or Admin can remove targets.' }, { status: 403 })

  const id = new URL(request.url).searchParams.get('id')
  if (!isUuid(id)) return NextResponse.json({ error: 'Target id is required.' }, { status: 400 })
  const { data: existing } = await service.from('crm_targets').select('*').eq('id', id).maybeSingle()
  if (!existing) return NextResponse.json({ error: 'Target not found.' }, { status: 404 })
  const { error } = await service.from('crm_targets').delete().eq('id', id)
  if (error) return dbError(error)
  await writeAudit(service, { entity: 'target', entityId: id, action: 'delete', oldData: existing, by: ctx.userId })
  return NextResponse.json({ ok: true })
}
