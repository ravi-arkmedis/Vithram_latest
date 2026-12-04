import { NextResponse } from 'next/server'
import { dbError, isDate, isUuid, monthPeriod, num, requireCrm, scopeManager, str } from '@/lib/crm/server'

type Row = Record<string, any>

// GET /api/crm/visits?month=YYYY-MM&salesManagerId=&status=&region=
export async function GET(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth

  const params = new URL(request.url).searchParams
  const period = monthPeriod(params.get('month'))
  const sm = scopeManager(ctx, params.get('salesManagerId'))
  const status = str(params.get('status'))
  const region = str(params.get('region'))

  let q = service
    .from('crm_visits')
    .select('*, customer:customer_master(customer_name), output:crm_visit_outputs(*), products:crm_visit_products(kind, product:product_master(id, product_code, product_name))')
    .gte('planned_date', period.start)
    .lt('planned_date', period.end)
    .order('planned_date', { ascending: true })
  if (sm) q = q.eq('sales_manager_id', sm)
  if (status) q = q.eq('status', status)
  if (region) q = q.eq('region', region)
  const { data, error } = await q
  if (error) return dbError(error)

  const { data: profiles } = await service.from('profiles').select('id, name')
  const names: Record<string, string> = {}
  for (const p of profiles ?? []) names[p.id] = p.name

  const visits = ((data ?? []) as Row[]).map((v) => ({
    ...v,
    output: Array.isArray(v.output) ? (v.output[0] ?? null) : v.output,
    manager_name: names[v.sales_manager_id] ?? '—',
    party: v.customer?.customer_name ?? v.prospect_name ?? '—',
  }))
  return NextResponse.json({ visits })
}

// POST /api/crm/visits — plan a customer visit
export async function POST(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth

  const body = await request.json().catch(() => ({}))
  const customerId = isUuid(body.customer_id) ? body.customer_id : null
  const prospect = str(body.prospect_name)
  if (!customerId && !prospect) {
    return NextResponse.json({ error: 'Select an existing customer or enter a prospect name.' }, { status: 400 })
  }
  if (!isDate(body.planned_date)) {
    return NextResponse.json({ error: 'Planned visit date is required.' }, { status: 400 })
  }
  const managerId = ctx.level === 'sales_manager' ? ctx.userId : isUuid(body.sales_manager_id) ? body.sales_manager_id : ctx.userId

  const { data: visit, error } = await service
    .from('crm_visits')
    .insert({
      sales_manager_id: managerId,
      customer_id: customerId,
      prospect_name: customerId ? null : prospect,
      contact_person: str(body.contact_person),
      location: str(body.location),
      region: str(body.region),
      planned_date: body.planned_date,
      purpose: str(body.purpose),
      expected_value: Math.max(0, num(body.expected_value)),
      remarks: str(body.remarks),
      status: 'planned',
      created_by: ctx.userId,
    })
    .select()
    .single()
  if (error) return dbError(error)

  const productIds: string[] = Array.isArray(body.product_ids) ? body.product_ids.filter(isUuid) : []
  if (productIds.length > 0) {
    const { error: pErr } = await service
      .from('crm_visit_products')
      .insert(productIds.map((product_id) => ({ visit_id: visit.id, product_id, kind: 'interest' })))
    if (pErr) console.error('[v0] CRM visit products insert failed:', pErr.message)
  }
  return NextResponse.json({ visit })
}

// PATCH /api/crm/visits — { id, action: 'reschedule' | 'cancel' | 'update' | 'link_quotation', ... }
export async function PATCH(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth

  const body = await request.json().catch(() => ({}))
  if (!isUuid(body.id)) return NextResponse.json({ error: 'Visit id is required.' }, { status: 400 })

  const { data: visit, error: fetchError } = await service.from('crm_visits').select('*').eq('id', body.id).maybeSingle()
  if (fetchError) return dbError(fetchError)
  if (!visit) return NextResponse.json({ error: 'Visit not found.' }, { status: 404 })
  if (ctx.level === 'sales_manager' && visit.sales_manager_id !== ctx.userId) {
    return NextResponse.json({ error: 'You can only change your own visits.' }, { status: 403 })
  }

  const patch: Row = { updated_at: new Date().toISOString() }
  switch (body.action) {
    case 'reschedule':
      if (!isDate(body.planned_date)) return NextResponse.json({ error: 'New visit date is required.' }, { status: 400 })
      patch.rescheduled_from = visit.planned_date
      patch.planned_date = body.planned_date
      patch.status = 'rescheduled'
      break
    case 'cancel':
      patch.status = 'cancelled'
      break
    case 'link_quotation':
      if (!isUuid(body.quotation_id)) return NextResponse.json({ error: 'Quotation id is required.' }, { status: 400 })
      patch.quotation_id = body.quotation_id
      break
    case 'update':
      if (body.purpose !== undefined) patch.purpose = str(body.purpose)
      if (body.remarks !== undefined) patch.remarks = str(body.remarks)
      if (body.expected_value !== undefined) patch.expected_value = Math.max(0, num(body.expected_value))
      if (body.contact_person !== undefined) patch.contact_person = str(body.contact_person)
      if (body.location !== undefined) patch.location = str(body.location)
      if (body.region !== undefined) patch.region = str(body.region)
      break
    default:
      return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
  }

  const { data, error } = await service.from('crm_visits').update(patch).eq('id', body.id).select().single()
  if (error) return dbError(error)
  return NextResponse.json({ visit: data })
}
