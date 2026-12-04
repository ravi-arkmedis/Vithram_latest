import { CrmContext, Period, Service, num, todayIst } from './server'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>

export interface Filters {
  period: Period
  salesManagerId: string | null
  channel: 'all' | 'direct' | 'distributor'
  region: string | null
}

export const OPPORTUNITY_OUTCOMES = ['opportunity', 'quotation_required', 'order_won']

class DbFailure extends Error {
  code?: string
  constructor(error: { code?: string; message?: string }) {
    super(error.message ?? 'Database error')
    this.code = error.code
  }
}

function must<T>(res: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (res.error) throw new DbFailure(res.error)
  return (res.data ?? ([] as unknown)) as T
}

export const sameRegion = (a: unknown, b: string | null) => !b || String(a ?? '').trim().toLowerCase() === b.trim().toLowerCase()
const sum = (rows: Row[], key: string) => rows.reduce((s, r) => s + num(r[key]), 0)

export interface Dataset {
  f: Filters
  recognition: string
  names: Record<string, string>
  managers: { id: string; name: string }[]
  distributors: Row[]
  /** every in-period order, unfiltered by attribution */
  allOrders: Row[]
  /** in-period orders after manager / channel / region filters (attributed only when any filter is active) */
  orders: Row[]
  visits: Row[]
  discussions: Row[]
  actions: Row[]
  forecasts: Row[]
  targets: Row[]
}

export async function loadDataset(service: Service, ctx: CrmContext, f: Filters): Promise<Dataset> {
  const sm = ctx.level === 'sales_manager' ? ctx.userId : f.salesManagerId
  const { period } = f

  const settingRes = await service.from('crm_settings').select('value').eq('key', 'sales_recognition').maybeSingle()
  if (settingRes.error) throw new DbFailure(settingRes.error)
  const recognition: string = settingRes.data?.value?.basis === 'order_dispatched' ? 'order_dispatched' : 'order_booked'

  const profiles = must<Row[]>(await service.from('profiles').select('id, name, role'))
  const names: Record<string, string> = {}
  for (const p of profiles) names[p.id] = p.name
  const managers = profiles
    .filter((p) => p.role === 'sales' && (!sm || p.id === sm))
    .map((p) => ({ id: p.id as string, name: p.name as string }))
    .sort((a, b) => a.name.localeCompare(b.name))

  let distQ = service
    .from('crm_distributors')
    .select('id, name, region, status, assigned_sales_manager_id, monthly_target')
  if (sm) distQ = distQ.eq('assigned_sales_manager_id', sm)
  const distributors = must<Row[]>(await distQ).filter((d) => sameRegion(d.region, f.region))
  const distIds = new Set(distributors.map((d) => d.id))

  // Orders, according to the configured sales-recognition rule.
  const orderCols =
    'id, order_number, customer_name, total_order_value, status, created_at, updated_at, crm_sales_manager_id, crm_channel, crm_distributor_id, crm_region'
  let orderQ = service.from('orders').select(orderCols).neq('status', 'cancelled')
  orderQ =
    recognition === 'order_dispatched'
      ? orderQ.in('status', ['completed', 'closed']).gte('updated_at', period.startTs).lt('updated_at', period.endTs)
      : orderQ.gte('created_at', period.startTs).lt('created_at', period.endTs)
  const allOrders = must<Row[]>(await orderQ)

  const filterActive = Boolean(sm) || Boolean(f.region) || f.channel !== 'all'
  const orders = allOrders.filter((o) => {
    if (!filterActive) return true
    if (!o.crm_channel) return false
    if (f.channel !== 'all' && o.crm_channel !== f.channel) return false
    if (sm && o.crm_sales_manager_id !== sm) return false
    if (f.region) {
      const region = o.crm_region ?? distributors.find((d) => d.id === o.crm_distributor_id)?.region
      if (!sameRegion(region, f.region)) return false
    }
    return true
  })

  let visitQ = service
    .from('crm_visits')
    .select('*, customer:customer_master(customer_name), output:crm_visit_outputs(*)')
    .gte('planned_date', period.start)
    .lt('planned_date', period.end)
  if (sm) visitQ = visitQ.eq('sales_manager_id', sm)
  const visits = must<Row[]>(await visitQ)
    .filter((v) => sameRegion(v.region, f.region))
    .map((v) => ({
      ...v,
      output: Array.isArray(v.output) ? (v.output[0] ?? null) : v.output,
      manager_name: names[v.sales_manager_id] ?? '—',
      party: v.customer?.customer_name ?? v.prospect_name ?? '—',
    }))

  let discQ = service
    .from('crm_distributor_discussions')
    .select('*, distributor:crm_distributors(name, region)')
    .gte('discussion_date', period.start)
    .lt('discussion_date', period.end)
  if (sm) discQ = discQ.eq('sales_manager_id', sm)
  const discussions = must<Row[]>(await discQ)
    .filter((d) => sameRegion(d.distributor?.region, f.region))
    .map((d) => ({ ...d, manager_name: names[d.sales_manager_id] ?? '—', party: d.distributor?.name ?? '—' }))

  let actQ = service.from('crm_action_points').select('*').neq('status', 'completed')
  if (sm) actQ = actQ.eq('sales_manager_id', sm)
  const today = todayIst()
  const actions = must<Row[]>(await actQ)
    .filter((a) => !f.region || !a.distributor_id || distIds.has(a.distributor_id))
    .map((a) => ({
      ...a,
      owner_name: names[a.owner_id] ?? '—',
      manager_name: names[a.sales_manager_id] ?? '—',
      overdue: Boolean(a.due_date && a.due_date < today),
    }))

  let fcQ = service
    .from('crm_forecasts')
    .select(
      '*, customer:customer_master(customer_name), product:product_master(product_name), distributor:crm_distributors(name, region), quotation:sales_quotations(sq_number, order_id), visit:crm_visits(region)',
    )
    .eq('month', period.start)
  if (sm) fcQ = fcQ.eq('sales_manager_id', sm)
  const forecasts = must<Row[]>(await fcQ)
    .filter((x) => f.channel === 'all' || x.channel === f.channel)
    .filter((x) => sameRegion(x.channel === 'distributor' ? x.distributor?.region : x.visit?.region, f.region))
    .map((x) => ({
      ...x,
      manager_name: names[x.sales_manager_id] ?? '—',
      party: x.channel === 'distributor' ? (x.distributor?.name ?? '—') : (x.customer?.customer_name ?? '—'),
      // Already turned into an order => it is counted in Sales Achieved, not in forecast.
      converted: Boolean(x.order_id || x.quotation?.order_id),
    }))

  const targets = must<Row[]>(await service.from('crm_targets').select('*').eq('month', period.start))

  return { f, recognition, names, managers, distributors, allOrders, orders, visits, discussions, actions, forecasts, targets }
}

export const liveForecasts = (ds: Dataset, channel?: 'direct' | 'distributor') =>
  ds.forecasts.filter((x) => x.status === 'open' && !x.converted && (!channel || x.channel === channel))

function pct(achieved: number, target: number): number | null {
  return target > 0 ? Math.round((achieved / target) * 1000) / 10 : null
}

export function summarize(ds: Dataset, sm: string | null) {
  const { f } = ds
  const direct = ds.orders.filter((o) => o.crm_channel === 'direct')
  const dist = ds.orders.filter((o) => o.crm_channel === 'distributor')
  const overallOrders = f.channel === 'all' && !sm && !f.region ? ds.allOrders : ds.orders

  const baseTargets = ds.targets.filter((t) => !t.product_id)
  const channelTarget = (c: string) => sum(baseTargets.filter((t) => t.target_type === 'channel' && t.channel === c), 'amount')
  const hasChannelTarget = (c: string) => baseTargets.some((t) => t.target_type === 'channel' && t.channel === c)
  const smTargets = baseTargets.filter((t) => t.target_type === 'sales_manager' && (!sm || t.sales_manager_id === sm))
  const distIds = new Set(ds.distributors.map((d) => d.id))
  const distTargets = baseTargets.filter((t) => t.target_type === 'distributor' && distIds.has(t.distributor_id))

  // Direct target: sales-manager targets (company channel target is used only for the unfiltered view).
  const useChannelTargets = !sm && !f.region
  const directTarget = useChannelTargets && hasChannelTarget('direct') ? channelTarget('direct') : sum(smTargets, 'amount')
  const distTarget = useChannelTargets && hasChannelTarget('distributor') ? channelTarget('distributor') : sum(distTargets, 'amount')
  const directTargetApplicable = !f.region

  const directForecast = sum(liveForecasts(ds, 'direct'), 'amount')
  const distForecast = sum(liveForecasts(ds, 'distributor'), 'amount')

  const directAchieved = sum(direct, 'total_order_value')
  const distAchieved = sum(dist, 'total_order_value')

  const visitsActive = ds.visits.filter((v) => v.status !== 'cancelled')
  const completedVisits = ds.visits.filter((v) => v.status === 'completed')
  const opportunities = completedVisits.filter((v) => v.output && OPPORTUNITY_OUTCOMES.includes(v.output.outcome))
  const openVisitActions = ds.actions.filter((a) => a.source === 'visit')
  const openDistActions = ds.actions.filter((a) => a.source === 'discussion')
  const discussionsPlanned = ds.discussions.filter((d) => d.status !== 'cancelled')
  const discussionsCompleted = ds.discussions.filter((d) => d.status === 'completed')

  const overallAchieved = sum(overallOrders, 'total_order_value')
  const overallTarget =
    (f.channel === 'distributor' ? 0 : directTargetApplicable ? directTarget : 0) + (f.channel === 'direct' ? 0 : distTarget)
  const overallForecast = (f.channel === 'distributor' ? 0 : directForecast) + (f.channel === 'direct' ? 0 : distForecast)

  const unattributed = ds.allOrders.filter((o) => !o.crm_channel)

  const managers = ds.managers.map((m) => {
    const mv = ds.visits.filter((v) => v.sales_manager_id === m.id)
    const done = mv.filter((v) => v.status === 'completed')
    const opps = done.filter((v) => v.output && OPPORTUNITY_OUTCOMES.includes(v.output.outcome))
    const mo = ds.allOrders.filter((o) => o.crm_channel === 'direct' && o.crm_sales_manager_id === m.id)
    const t = ds.targets.find((x) => x.target_type === 'sales_manager' && x.sales_manager_id === m.id && !x.product_id)
    const sales = sum(mo, 'total_order_value')
    return {
      id: m.id,
      name: m.name,
      visitsDone: done.length,
      visitsTarget: t?.visits_target ?? null,
      opportunities: opps.length,
      opportunitiesTarget: t?.opportunities_target ?? null,
      orders: mo.length,
      ordersTarget: t?.orders_target ?? null,
      sales,
      salesTarget: t ? num(t.amount) : null,
      achievementPct: t ? pct(sales, num(t.amount)) : null,
    }
  })

  return {
    period: f.period.month,
    recognition: ds.recognition,
    overall: {
      target: overallTarget,
      achieved: overallAchieved,
      gap: Math.max(0, overallTarget - overallAchieved),
      achievementPct: pct(overallAchieved, overallTarget),
      forecast: overallForecast,
      projected: overallAchieved + overallForecast,
      unattributed: { count: unattributed.length, value: sum(unattributed, 'total_order_value') },
    },
    direct: {
      target: directTarget,
      targetApplicable: directTargetApplicable,
      achieved: directAchieved,
      gap: Math.max(0, directTarget - directAchieved),
      achievementPct: pct(directAchieved, directTarget),
      visitsPlanned: visitsActive.length,
      visitsCompleted: completedVisits.length,
      opportunities: opportunities.length,
      ordersWon: direct.length,
      pendingActions: openVisitActions.length,
      overdueActions: openVisitActions.filter((a) => a.overdue).length,
      forecast: directForecast,
    },
    distributor: {
      target: distTarget,
      achieved: distAchieved,
      gap: Math.max(0, distTarget - distAchieved),
      achievementPct: pct(distAchieved, distTarget),
      activeDistributors: ds.distributors.filter((d) => d.status === 'active').length,
      discussionsPlanned: discussionsPlanned.length,
      discussionsCompleted: discussionsCompleted.length,
      ordersReceived: dist.length,
      pendingCommitments: openDistActions.length,
      overdueCommitments: openDistActions.filter((a) => a.overdue).length,
      forecast: distForecast,
    },
    managers,
  }
}

type Kind = 'text' | 'money' | 'date' | 'status'
export interface DrillResult {
  title: string
  columns: { key: string; label: string; kind?: Kind }[]
  rows: Row[]
}

const channelLabel = (c: unknown) => (c === 'direct' ? 'Direct' : c === 'distributor' ? 'Distributor' : 'Not attributed')

function orderRows(ds: Dataset, list: Row[]): Row[] {
  return list.map((o) => ({
    id: o.id,
    order_number: o.order_number,
    customer: o.customer_name ?? '—',
    channel: channelLabel(o.crm_channel),
    manager: ds.names[o.crm_sales_manager_id] ?? '—',
    value: num(o.total_order_value),
    status: o.status,
    date: (ds.recognition === 'order_dispatched' ? o.updated_at : o.created_at)?.slice(0, 10),
  }))
}

const ORDER_COLS: DrillResult['columns'] = [
  { key: 'order_number', label: 'Order' },
  { key: 'customer', label: 'Customer' },
  { key: 'channel', label: 'Channel' },
  { key: 'manager', label: 'Sales Manager' },
  { key: 'value', label: 'Value', kind: 'money' },
  { key: 'status', label: 'Status', kind: 'status' },
  { key: 'date', label: 'Date', kind: 'date' },
]
const VISIT_COLS: DrillResult['columns'] = [
  { key: 'party', label: 'Customer / Prospect' },
  { key: 'manager_name', label: 'Sales Manager' },
  { key: 'planned_date', label: 'Planned', kind: 'date' },
  { key: 'purpose', label: 'Purpose' },
  { key: 'expected_value', label: 'Expected Value', kind: 'money' },
  { key: 'status', label: 'Status', kind: 'status' },
]
const ACTION_COLS: DrillResult['columns'] = [
  { key: 'description', label: 'Action' },
  { key: 'party_name', label: 'Customer / Distributor' },
  { key: 'owner_name', label: 'Owner' },
  { key: 'due_date', label: 'Due', kind: 'date' },
  { key: 'priority', label: 'Priority', kind: 'status' },
  { key: 'status', label: 'Status', kind: 'status' },
]
const FORECAST_COLS: DrillResult['columns'] = [
  { key: 'party', label: 'Customer / Distributor' },
  { key: 'manager_name', label: 'Sales Manager' },
  { key: 'description', label: 'Description' },
  { key: 'amount', label: 'Amount', kind: 'money' },
  { key: 'expected_closing_date', label: 'Expected Close', kind: 'date' },
  { key: 'confidence', label: 'Confidence', kind: 'status' },
]
const DISC_COLS: DrillResult['columns'] = [
  { key: 'party', label: 'Distributor' },
  { key: 'manager_name', label: 'Sales Manager' },
  { key: 'discussion_date', label: 'Date', kind: 'date' },
  { key: 'expected_business', label: 'Expected Business', kind: 'money' },
  { key: 'status', label: 'Status', kind: 'status' },
]

export function drill(ds: Dataset, metric: string): DrillResult | null {
  switch (metric) {
    case 'orders_all':
      return { title: 'Sales Achieved - Orders', columns: ORDER_COLS, rows: orderRows(ds, ds.f.channel === 'all' && !ds.f.salesManagerId && !ds.f.region ? ds.allOrders : ds.orders) }
    case 'orders_direct':
      return { title: 'Direct Sales - Orders', columns: ORDER_COLS, rows: orderRows(ds, ds.orders.filter((o) => o.crm_channel === 'direct')) }
    case 'orders_distributor':
      return { title: 'Distributor Sales - Orders', columns: ORDER_COLS, rows: orderRows(ds, ds.orders.filter((o) => o.crm_channel === 'distributor')) }
    case 'orders_unattributed':
      return { title: 'Orders not attributed to a channel', columns: ORDER_COLS, rows: orderRows(ds, ds.allOrders.filter((o) => !o.crm_channel)) }
    case 'visits_planned':
      return { title: 'Visits Planned', columns: VISIT_COLS, rows: ds.visits.filter((v) => v.status !== 'cancelled') }
    case 'visits_completed':
      return { title: 'Visits Completed', columns: VISIT_COLS, rows: ds.visits.filter((v) => v.status === 'completed') }
    case 'opportunities':
      return {
        title: 'Opportunities Generated',
        columns: VISIT_COLS,
        rows: ds.visits.filter((v) => v.status === 'completed' && v.output && OPPORTUNITY_OUTCOMES.includes(v.output.outcome)),
      }
    case 'actions_direct':
      return { title: 'Pending Action Points - Direct Sales', columns: ACTION_COLS, rows: ds.actions.filter((a) => a.source === 'visit') }
    case 'actions_distributor':
      return { title: 'Pending Commitments - Distributors', columns: ACTION_COLS, rows: ds.actions.filter((a) => a.source === 'discussion') }
    case 'distributors_active':
      return {
        title: 'Active Distributors',
        columns: [
          { key: 'name', label: 'Distributor' },
          { key: 'region', label: 'Region' },
          { key: 'manager', label: 'Sales Manager' },
          { key: 'monthly_target', label: 'Monthly Target', kind: 'money' },
        ],
        rows: ds.distributors.filter((d) => d.status === 'active').map((d) => ({ ...d, manager: ds.names[d.assigned_sales_manager_id] ?? '—' })),
      }
    case 'discussions_planned':
      return { title: 'Discussions Planned', columns: DISC_COLS, rows: ds.discussions.filter((d) => d.status !== 'cancelled') }
    case 'discussions_completed':
      return { title: 'Discussions Completed', columns: DISC_COLS, rows: ds.discussions.filter((d) => d.status === 'completed') }
    case 'forecast_direct':
      return { title: 'Expected Forecast - Direct Sales', columns: FORECAST_COLS, rows: liveForecasts(ds, 'direct') }
    case 'forecast_distributor':
      return { title: 'Expected Forecast - Distributors', columns: FORECAST_COLS, rows: liveForecasts(ds, 'distributor') }
    case 'forecast_all':
      return { title: 'Expected Forecast', columns: FORECAST_COLS, rows: liveForecasts(ds) }
    default:
      return null
  }
}

export function dbFailureOf(err: unknown): { code?: string; message?: string } | null {
  return err instanceof DbFailure ? { code: err.code, message: err.message } : null
}
