import { NextResponse } from 'next/server'
import { dbError, num, requireCrm } from '@/lib/crm/server'
import { parseFilters } from '@/lib/crm/filters'
import { dbFailureOf, liveForecasts, loadDataset, type Row } from '@/lib/crm/metrics'

const sum = (rows: Row[], key: string) => rows.reduce((s, r) => s + num(r[key]), 0)

// GET /api/crm/distributor-performance?month=YYYY-MM&salesManagerId=&region=
// Per-distributor target vs actual, forecast, gap, open orders, pending actions and last discussion.
export async function GET(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth

  const f = parseFilters(new URL(request.url).searchParams, ctx)
  try {
    const ds = await loadDataset(service, ctx, f)
    const ids = ds.distributors.map((d) => d.id as string)
    if (ids.length === 0) return NextResponse.json({ rows: [] })

    // Open orders and last discussion are not limited to the selected month.
    const [openRes, lastRes] = await Promise.all([
      service
        .from('orders')
        .select('crm_distributor_id, status')
        .in('crm_distributor_id', ids)
        .not('status', 'in', '(completed,closed,cancelled)'),
      service
        .from('crm_distributor_discussions')
        .select('distributor_id, discussion_date')
        .in('distributor_id', ids)
        .eq('status', 'completed')
        .order('discussion_date', { ascending: false }),
    ])
    if (openRes.error) return dbError(openRes.error)
    if (lastRes.error) return dbError(lastRes.error)

    const openCount: Record<string, number> = {}
    for (const o of (openRes.data ?? []) as Row[]) openCount[o.crm_distributor_id] = (openCount[o.crm_distributor_id] ?? 0) + 1
    const lastDiscussion: Record<string, string> = {}
    for (const d of (lastRes.data ?? []) as Row[]) if (!lastDiscussion[d.distributor_id]) lastDiscussion[d.distributor_id] = d.discussion_date

    const forecasts = liveForecasts(ds, 'distributor')
    const rows = ds.distributors.map((d) => {
      const monthTargets = ds.targets.filter((t) => t.target_type === 'distributor' && t.distributor_id === d.id && !t.product_id)
      const target = monthTargets.length ? sum(monthTargets, 'amount') : num(d.monthly_target)
      const actual = sum(
        ds.allOrders.filter((o) => o.crm_distributor_id === d.id),
        'total_order_value',
      )
      const forecast = sum(
        forecasts.filter((x) => x.distributor_id === d.id),
        'amount',
      )
      return {
        id: d.id,
        name: d.name,
        region: d.region,
        status: d.status,
        manager_name: ds.names[d.assigned_sales_manager_id] ?? '—',
        target,
        actual,
        achievement: target > 0 ? Math.round((actual / target) * 1000) / 10 : null,
        forecast,
        gap: Math.max(target - actual - forecast, 0),
        open_orders: openCount[d.id] ?? 0,
        pending_actions: ds.actions.filter((a) => a.distributor_id === d.id).length,
        last_discussion: lastDiscussion[d.id] ?? null,
      }
    })
    return NextResponse.json({ rows })
  } catch (err) {
    const failure = dbFailureOf(err)
    if (failure) return dbError(failure)
    console.error('[v0] CRM distributor performance error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
