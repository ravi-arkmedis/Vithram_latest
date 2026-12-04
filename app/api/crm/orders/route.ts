import { NextResponse } from 'next/server'
import { dbError, isPrivileged, isUuid, monthPeriod, requireCrm, str, writeAudit } from '@/lib/crm/server'

type Row = Record<string, any>

// GET /api/crm/orders?month=YYYY-MM&attribution=all|missing
// Orders in the month with their CRM attribution, so they can be assigned to a Sales Manager and channel.
export async function GET(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth

  const params = new URL(request.url).searchParams
  const period = monthPeriod(params.get('month'))
  let q = service
    .from('orders')
    .select('id, order_number, customer_name, total_order_value, status, created_at, crm_sales_manager_id, crm_channel, crm_distributor_id, crm_region')
    .neq('status', 'cancelled')
    .gte('created_at', period.startTs)
    .lt('created_at', period.endTs)
    .order('created_at', { ascending: false })
    .limit(500)
  if (params.get('attribution') === 'missing') q = q.is('crm_channel', null)
  else if (ctx.level === 'sales_manager') q = q.or(`crm_sales_manager_id.eq.${ctx.userId},crm_channel.is.null`)
  const { data, error } = await q
  if (error) return dbError(error)

  const { data: profiles } = await service.from('profiles').select('id, name')
  const names: Record<string, string> = {}
  for (const p of profiles ?? []) names[p.id] = p.name
  return NextResponse.json({
    orders: ((data ?? []) as Row[]).map((o) => ({ ...o, manager_name: names[o.crm_sales_manager_id] ?? null })),
  })
}

// PATCH /api/crm/orders — { id, crm_channel: 'direct'|'distributor', crm_sales_manager_id?, crm_distributor_id?, crm_region? }
export async function PATCH(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth

  const body = await request.json().catch(() => ({}))
  if (!isUuid(body.id)) return NextResponse.json({ error: 'Order id is required.' }, { status: 400 })
  if (body.crm_channel !== 'direct' && body.crm_channel !== 'distributor') {
    return NextResponse.json({ error: 'Select Direct or Distributor.' }, { status: 400 })
  }

  const { data: order, error: oErr } = await service
    .from('orders')
    .select('id, order_number, crm_sales_manager_id, crm_channel, crm_distributor_id, crm_region')
    .eq('id', body.id)
    .maybeSingle()
  if (oErr) return dbError(oErr)
  if (!order) return NextResponse.json({ error: 'Order not found.' }, { status: 404 })
  if (ctx.level === 'sales_manager' && order.crm_sales_manager_id && order.crm_sales_manager_id !== ctx.userId) {
    return NextResponse.json({ error: 'This order belongs to another Sales Manager.' }, { status: 403 })
  }

  let managerId: string | null = isUuid(body.crm_sales_manager_id) ? body.crm_sales_manager_id : null
  let distributorId: string | null = null
  let region: string | null = str(body.crm_region)

  if (body.crm_channel === 'distributor') {
    if (!isUuid(body.crm_distributor_id)) return NextResponse.json({ error: 'Select the distributor.' }, { status: 400 })
    const { data: dist } = await service.from('crm_distributors').select('id, region, assigned_sales_manager_id').eq('id', body.crm_distributor_id).maybeSingle()
    if (!dist) return NextResponse.json({ error: 'Distributor not found.' }, { status: 404 })
    distributorId = dist.id
    managerId = managerId ?? dist.assigned_sales_manager_id
    region = dist.region ?? region
  }
  if (ctx.level === 'sales_manager') managerId = ctx.userId
  if (!managerId) return NextResponse.json({ error: 'Select the Sales Manager.' }, { status: 400 })

  const patch = { crm_channel: body.crm_channel, crm_sales_manager_id: managerId, crm_distributor_id: distributorId, crm_region: region }
  const { data, error } = await service.from('orders').update(patch).eq('id', order.id).select('id, order_number, crm_channel, crm_sales_manager_id, crm_distributor_id, crm_region').single()
  if (error) return dbError(error)
  await writeAudit(service, { entity: 'order_attribution', entityId: order.id, action: 'update', oldData: order, newData: data, by: ctx.userId })
  return NextResponse.json({ order: data, canReassign: isPrivileged(ctx) })
}
