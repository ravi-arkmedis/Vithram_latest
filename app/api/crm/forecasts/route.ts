import { NextResponse } from 'next/server'
import { dbError, isDate, isUuid, monthPeriod, num, requireCrm, scopeManager, str, writeAudit } from '@/lib/crm/server'

type Row = Record<string, any>
const CONFIDENCE = ['high', 'medium', 'low']
const STATUSES = ['open', 'won', 'lost', 'dropped']

function conflictMessage(error: { code?: string; message?: string }) {
  if (error.code === '23505') {
    return 'An open forecast already exists for this quotation or visit. Update that one instead of adding a duplicate.'
  }
  return null
}

// GET /api/crm/forecasts?month=&salesManagerId=&channel=&history=<id>
export async function GET(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth

  const params = new URL(request.url).searchParams
  const { data: profiles } = await service.from('profiles').select('id, name')
  const names: Record<string, string> = {}
  for (const p of profiles ?? []) names[p.id] = p.name

  const historyId = params.get('history')
  if (isUuid(historyId)) {
    const { data, error } = await service
      .from('crm_audit_log')
      .select('*')
      .eq('entity', 'forecast')
      .eq('entity_id', historyId)
      .order('changed_at', { ascending: false })
    if (error) return dbError(error)
    return NextResponse.json({ history: ((data ?? []) as Row[]).map((h) => ({ ...h, changed_by_name: names[h.changed_by] ?? '—' })) })
  }

  const period = monthPeriod(params.get('month'))
  const sm = scopeManager(ctx, params.get('salesManagerId'))
  const channel = params.get('channel')
  let q = service
    .from('crm_forecasts')
    .select(
      '*, customer:customer_master(customer_name), product:product_master(product_name), distributor:crm_distributors(name), quotation:sales_quotations(sq_number, order_id)',
    )
    .eq('month', period.start)
    .order('expected_closing_date', { ascending: true, nullsFirst: false })
  if (sm) q = q.eq('sales_manager_id', sm)
  if (channel === 'direct' || channel === 'distributor') q = q.eq('channel', channel)
  const { data, error } = await q
  if (error) return dbError(error)

  return NextResponse.json({
    forecasts: ((data ?? []) as Row[]).map((x) => ({
      ...x,
      manager_name: names[x.sales_manager_id] ?? '—',
      party: x.channel === 'distributor' ? (x.distributor?.name ?? '—') : (x.customer?.customer_name ?? '—'),
      converted: Boolean(x.order_id || x.quotation?.order_id),
    })),
  })
}

// POST /api/crm/forecasts
export async function POST(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth

  const body = await request.json().catch(() => ({}))
  const channel = body.channel === 'distributor' ? 'distributor' : 'direct'
  const amount = num(body.amount)
  if (amount <= 0) return NextResponse.json({ error: 'Forecast amount must be greater than zero.' }, { status: 400 })

  const closing = isDate(body.expected_closing_date) ? body.expected_closing_date : null
  const month = closing ? `${closing.slice(0, 7)}-01` : monthPeriod(body.month).start
  const managerId = ctx.level === 'sales_manager' ? ctx.userId : isUuid(body.sales_manager_id) ? body.sales_manager_id : ctx.userId

  if (channel === 'distributor' && !isUuid(body.distributor_id)) {
    return NextResponse.json({ error: 'Select a distributor for a distributor forecast.' }, { status: 400 })
  }
  if (channel === 'direct' && !isUuid(body.customer_id) && !str(body.description)) {
    return NextResponse.json({ error: 'Select a customer or add a description.' }, { status: 400 })
  }

  const row = {
    month,
    channel,
    sales_manager_id: managerId,
    distributor_id: channel === 'distributor' ? body.distributor_id : null,
    customer_id: channel === 'direct' && isUuid(body.customer_id) ? body.customer_id : null,
    product_id: isUuid(body.product_id) ? body.product_id : null,
    description: str(body.description),
    amount,
    expected_closing_date: closing,
    confidence: CONFIDENCE.includes(body.confidence) ? body.confidence : 'medium',
    quotation_id: isUuid(body.quotation_id) ? body.quotation_id : null,
    visit_id: isUuid(body.visit_id) ? body.visit_id : null,
    created_by: ctx.userId,
  }
  const { data, error } = await service.from('crm_forecasts').insert(row).select().single()
  if (error) return NextResponse.json({ error: conflictMessage(error) ?? error.message }, { status: error.code === '23505' ? 409 : 400 })
  await writeAudit(service, { entity: 'forecast', entityId: data.id, action: 'create', newData: data, by: ctx.userId })
  return NextResponse.json({ forecast: data })
}

// PATCH /api/crm/forecasts — { id, ...fields }. Every change is written to the audit log.
export async function PATCH(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth

  const body = await request.json().catch(() => ({}))
  if (!isUuid(body.id)) return NextResponse.json({ error: 'Forecast id is required.' }, { status: 400 })

  const { data: existing, error: fErr } = await service.from('crm_forecasts').select('*').eq('id', body.id).maybeSingle()
  if (fErr) return dbError(fErr)
  if (!existing) return NextResponse.json({ error: 'Forecast not found.' }, { status: 404 })
  if (ctx.level === 'sales_manager' && existing.sales_manager_id !== ctx.userId) {
    return NextResponse.json({ error: 'You can only change your own forecasts.' }, { status: 403 })
  }

  const patch: Row = { updated_at: new Date().toISOString() }
  if (body.amount !== undefined) {
    if (num(body.amount) <= 0) return NextResponse.json({ error: 'Forecast amount must be greater than zero.' }, { status: 400 })
    patch.amount = num(body.amount)
  }
  if (body.expected_closing_date !== undefined) {
    patch.expected_closing_date = isDate(body.expected_closing_date) ? body.expected_closing_date : null
    if (patch.expected_closing_date) patch.month = `${patch.expected_closing_date.slice(0, 7)}-01`
  }
  if (body.confidence !== undefined && CONFIDENCE.includes(body.confidence)) patch.confidence = body.confidence
  if (body.description !== undefined) patch.description = str(body.description)
  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status)) return NextResponse.json({ error: 'Invalid status.' }, { status: 400 })
    patch.status = body.status
  }
  if (body.quotation_id !== undefined) patch.quotation_id = isUuid(body.quotation_id) ? body.quotation_id : null

  const { data, error } = await service.from('crm_forecasts').update(patch).eq('id', body.id).select().single()
  if (error) return NextResponse.json({ error: conflictMessage(error) ?? error.message }, { status: error.code === '23505' ? 409 : 400 })
  await writeAudit(service, { entity: 'forecast', entityId: data.id, action: 'update', oldData: existing, newData: data, by: ctx.userId })
  return NextResponse.json({ forecast: data })
}
