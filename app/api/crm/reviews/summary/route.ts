import { NextResponse } from 'next/server'
import {
  addDays,
  dbError,
  monthPeriod,
  num,
  requireCrm,
  scopeManager,
  todayIst,
  weekStartOf,
} from '@/lib/crm/server'
import { parseFilters } from '@/lib/crm/filters'
import { OPPORTUNITY_OUTCOMES, dbFailureOf, liveForecasts, loadDataset, summarize } from '@/lib/crm/metrics'

type Row = Record<string, any>
const sum = (rows: Row[], key: string) => rows.reduce((s, r) => s + num(r[key]), 0)

// GET /api/crm/reviews/summary?type=weekly&weekStart=YYYY-MM-DD&salesManagerId=
// GET /api/crm/reviews/summary?type=monthly&month=YYYY-MM&salesManagerId=
export async function GET(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth

  const params = new URL(request.url).searchParams
  try {
    if (params.get('type') === 'monthly') return await monthly(request, ctx, service)
    return await weekly(params, ctx, service)
  } catch (err) {
    const failure = dbFailureOf(err)
    if (failure) return dbError(failure)
    if (err && typeof err === 'object' && 'code' in err) return dbError(err as { code?: string; message?: string })
    console.error('[v0] CRM review summary error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

async function weekly(params: URLSearchParams, ctx: any, service: any) {
  const weekStart = weekStartOf(params.get('weekStart'))
  const weekEnd = addDays(weekStart, 7) // exclusive
  const nextEnd = addDays(weekStart, 14)
  const sm = scopeManager(ctx, params.get('salesManagerId'))
  const startTs = `${weekStart}T00:00:00+05:30`
  const endTs = `${weekEnd}T00:00:00+05:30`
  const today = todayIst()

  let visitQ = service
    .from('crm_visits')
    .select('*, customer:customer_master(customer_name), output:crm_visit_outputs(outcome)')
    .gte('planned_date', weekStart)
    .lt('planned_date', nextEnd)
  if (sm) visitQ = visitQ.eq('sales_manager_id', sm)
  const visitRes = await visitQ
  if (visitRes.error) return dbError(visitRes.error)
  const allVisits = ((visitRes.data ?? []) as Row[]).map((v): Row => ({
    ...v,
    output: Array.isArray(v.output) ? (v.output[0] ?? null) : v.output,
    party: v.customer?.customer_name ?? v.prospect_name ?? '—',
  }))
  const visits = allVisits.filter((v) => v.planned_date < weekEnd && v.status !== 'cancelled')
  const nextVisits = allVisits.filter((v) => v.planned_date >= weekEnd && v.status !== 'cancelled')
  const done = visits.filter((v) => v.status === 'completed')

  const quotationIds = visits.map((v) => v.quotation_id).filter(Boolean)
  let quotationsRaised = 0
  if (quotationIds.length > 0) {
    const { data } = await service.from('sales_quotations').select('id, created_at').in('id', quotationIds)
    quotationsRaised = ((data ?? []) as Row[]).filter((q) => q.created_at >= startTs && q.created_at < endTs).length
  }

  let discQ = service
    .from('crm_distributor_discussions')
    .select('*, distributor:crm_distributors(name)')
    .gte('discussion_date', weekStart)
    .lt('discussion_date', nextEnd)
  if (sm) discQ = discQ.eq('sales_manager_id', sm)
  const discRes = await discQ
  if (discRes.error) return dbError(discRes.error)
  const allDisc = ((discRes.data ?? []) as Row[]).map((d): Row => ({ ...d, party: d.distributor?.name ?? '—' }))
  const discThisWeek = allDisc.filter((d) => d.discussion_date < weekEnd)
  const discNext = allDisc.filter((d) => d.discussion_date >= weekEnd && d.status === 'planned')

  let orderQ = service
    .from('orders')
    .select('id, total_order_value, crm_channel, crm_sales_manager_id')
    .neq('status', 'cancelled')
    .gte('created_at', startTs)
    .lt('created_at', endTs)
    .not('crm_channel', 'is', null)
  if (sm) orderQ = orderQ.eq('crm_sales_manager_id', sm)
  const orderRes = await orderQ
  if (orderRes.error) return dbError(orderRes.error)
  const orders = (orderRes.data ?? []) as Row[]
  const directOrders = orders.filter((o) => o.crm_channel === 'direct')
  const distOrders = orders.filter((o) => o.crm_channel === 'distributor')

  let actQ = service.from('crm_action_points').select('id, source, due_date').neq('status', 'completed')
  if (sm) actQ = actQ.eq('sales_manager_id', sm)
  const actRes = await actQ
  if (actRes.error) return dbError(actRes.error)
  const actions = (actRes.data ?? []) as Row[]
  const visitActions = actions.filter((a) => a.source === 'visit')
  const distActions = actions.filter((a) => a.source === 'discussion')

  const auditRes = await service
    .from('crm_audit_log')
    .select('action, old_data, new_data')
    .eq('entity', 'forecast')
    .gte('changed_at', startTs)
    .lt('changed_at', endTs)
  const forecastChanges = ((auditRes.data ?? []) as Row[]).filter((a) => {
    const d = a.new_data ?? a.old_data
    return d && (!sm || d.sales_manager_id === sm)
  })
  const changeFor = (channel: string) => {
    const rows = forecastChanges.filter((a) => (a.new_data ?? a.old_data)?.channel === channel)
    const net = rows.reduce((s, a) => s + num(a.new_data?.amount) - num(a.old_data?.amount), 0)
    return { changes: rows.length, netChange: net }
  }

  return NextResponse.json({
    type: 'weekly',
    weekStart,
    weekEnd: addDays(weekStart, 6),
    direct: {
      visitsPlanned: visits.length,
      visitsCompleted: done.length,
      opportunities: done.filter((v) => v.output && OPPORTUNITY_OUTCOMES.includes(v.output.outcome)).length,
      quotationsRaised,
      ordersReceived: directOrders.length,
      ordersValue: sum(directOrders, 'total_order_value'),
      pendingActions: visitActions.length,
      overdueActions: visitActions.filter((a) => a.due_date && a.due_date < today).length,
      forecast: changeFor('direct'),
      nextWeekPlan: nextVisits.map((v) => ({ id: v.id, party: v.party, planned_date: v.planned_date, purpose: v.purpose })),
    },
    distributor: {
      discussionsPlanned: discThisWeek.filter((d) => d.status !== 'cancelled').length,
      discussionsCompleted: discThisWeek.filter((d) => d.status === 'completed').length,
      ordersReceived: distOrders.length,
      ordersValue: sum(distOrders, 'total_order_value'),
      pendingCommitments: distActions.length,
      overdueCommitments: distActions.filter((a) => a.due_date && a.due_date < today).length,
      forecast: changeFor('distributor'),
      nextWeekPlan: discNext.map((d) => ({ id: d.id, party: d.party, planned_date: d.discussion_date })),
    },
  })
}

async function monthly(request: Request, ctx: any, service: any) {
  const f = parseFilters(new URL(request.url).searchParams, ctx)
  f.channel = 'all'
  const ds = await loadDataset(service, ctx, f)
  const summary = summarize(ds, f.salesManagerId)

  // Distributor-wise
  const distributors = ds.distributors.map((d) => {
    const t = ds.targets.find((x) => x.target_type === 'distributor' && x.distributor_id === d.id && !x.product_id)
    const achieved = sum(
      ds.orders.filter((o) => o.crm_channel === 'distributor' && o.crm_distributor_id === d.id),
      'total_order_value',
    )
    const target = t ? num(t.amount) : 0
    return {
      id: d.id,
      name: d.name,
      region: d.region,
      target,
      achieved,
      achievementPct: target > 0 ? Math.round((achieved / target) * 1000) / 10 : null,
    }
  })

  // Product-wise (from order line items) vs product targets
  const period = f.period
  const orderRes = await service
    .from('orders')
    .select('id, line_items, crm_channel, crm_sales_manager_id')
    .neq('status', 'cancelled')
    .gte('created_at', period.startTs)
    .lt('created_at', period.endTs)
  const orderIds = new Set(ds.orders.map((o) => o.id))
  const productAgg = new Map<string, { name: string; qty: number; value: number }>()
  for (const o of (orderRes.data ?? []) as Row[]) {
    if (!orderIds.has(o.id) && !(f.channel === 'all' && !f.salesManagerId && !f.region)) continue
    const items = Array.isArray(o.line_items) ? o.line_items : []
    for (const li of items) {
      const code = String(li.productCode ?? li.product_code ?? li.partNumber ?? li.productName ?? 'Unknown')
      const name = String(li.productName ?? li.product_name ?? code)
      const qty = num(li.quantity ?? li.qty)
      const value = num(li.totalValue ?? li.total ?? li.amount ?? num(li.unitPrice ?? li.rate) * qty)
      const cur = productAgg.get(code) ?? { name, qty: 0, value: 0 }
      cur.qty += qty
      cur.value += value
      productAgg.set(code, cur)
    }
  }
  const productTargets = ds.targets.filter((t) => t.product_id)
  const productIds = productTargets.map((t) => t.product_id)
  const { data: prodRows } = productIds.length
    ? await service.from('product_master').select('id, product_code, product_name').in('id', productIds)
    : { data: [] as Row[] }
  const productCodeById = new Map<string, Row>(((prodRows ?? []) as Row[]).map((p) => [p.id, p]))
  const products = Array.from(productAgg.entries()).map(([code, v]) => ({ code, name: v.name, qty: v.qty, value: v.value, target: 0 }))
  for (const t of productTargets) {
    const p = productCodeById.get(t.product_id)
    if (!p) continue
    const hit = products.find((x) => x.code === p.product_code)
    if (hit) hit.target += num(t.amount)
    else products.push({ code: p.product_code, name: p.product_name, qty: 0, value: 0, target: num(t.amount) })
  }
  products.sort((a, b) => b.value - a.value)

  // Forecast accuracy: how close what was forecast for the month is to what was achieved.
  const forecasted = sum(ds.forecasts.filter((x) => x.status !== 'dropped'), 'amount')
  const achieved = summary.overall.achieved
  const accuracy = forecasted > 0 ? Math.max(0, Math.round((100 - (Math.abs(achieved - forecasted) / forecasted) * 100) * 10) / 10) : null
  const forecastWon = sum(ds.forecasts.filter((x) => x.status === 'won' || x.converted), 'amount')

  return NextResponse.json({
    type: 'monthly',
    month: monthPeriod(f.period.month).month,
    summary,
    distributors,
    products,
    forecast: {
      forecasted,
      achieved,
      accuracy,
      converted: forecastWon,
      stillOpen: sum(liveForecasts(ds), 'amount'),
    },
    shortfall: Math.max(0, summary.overall.target - summary.overall.achieved),
  })
}
