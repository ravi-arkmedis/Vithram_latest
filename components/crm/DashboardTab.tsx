'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { Button } from '@/components/ui/button'
import { fetcher, inr, qs, send, type CrmFilters, type CrmMeta, type Row } from '@/lib/crm/client'
import { DataTable, Empty, ErrorNote, Field, inputCls, Kpi, Modal, Panel, pctText } from './ui'

interface Props {
  meta: CrmMeta
  filters: CrmFilters
}

const filterQs = (f: CrmFilters) => qs({ month: f.month, salesManagerId: f.salesManagerId, channel: f.channel, region: f.region })

export function DashboardTab({ meta, filters }: Props) {
  const { data, error, isLoading } = useSWR(`/api/crm/dashboard${filterQs(filters)}`, fetcher)
  const [metric, setMetric] = useState<string | null>(null)
  const [attributing, setAttributing] = useState(false)

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading dashboard…</p>
  if (error) return <ErrorNote>{error.message}</ErrorNote>
  if (!data) return null

  const { overall, direct, distributor, managers } = data
  const showDirect = filters.channel !== 'distributor'
  const showDist = filters.channel !== 'direct'

  return (
    <div className="flex flex-col gap-4">
      {overall.unattributed.count > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <span>
            {overall.unattributed.count} order(s) worth {inr(overall.unattributed.value)} are not yet assigned to a Sales Manager and channel. They count in
            overall sales only.
          </span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setMetric('orders_unattributed')}>
              View
            </Button>
            <Button size="sm" onClick={() => setAttributing(true)}>
              Assign
            </Button>
          </div>
        </div>
      ) : null}

      <Panel title="Overall sales">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Kpi title="Target" value={inr(overall.target)} />
          <Kpi title="Sales achieved" value={inr(overall.achieved)} onClick={() => setMetric('orders_all')} sub={`Recognised on: ${data.recognition === 'order_dispatched' ? 'dispatch' : 'order booked'}`} />
          <Kpi title="Achievement" value={pctText(overall.achievementPct)} />
          <Kpi title="Gap to target" value={inr(overall.gap)} tone={overall.gap > 0 ? 'warn' : 'good'} />
          <Kpi title="Expected forecast" value={inr(overall.forecast)} onClick={() => setMetric('forecast_all')} />
          <Kpi title="Achieved + forecast" value={inr(overall.projected)} />
        </div>
      </Panel>

      {showDirect ? (
        <Panel title="Direct sales">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-5">
            <Kpi title="Target" value={direct.targetApplicable ? inr(direct.target) : 'n/a for region view'} />
            <Kpi title="Achieved" value={inr(direct.achieved)} onClick={() => setMetric('orders_direct')} />
            <Kpi title="Achievement" value={pctText(direct.achievementPct)} />
            <Kpi title="Gap" value={inr(direct.gap)} tone={direct.gap > 0 ? 'warn' : 'good'} />
            <Kpi title="Expected forecast" value={inr(direct.forecast)} onClick={() => setMetric('forecast_direct')} />
            <Kpi title="Visits planned" value={direct.visitsPlanned} onClick={() => setMetric('visits_planned')} />
            <Kpi title="Visits completed" value={direct.visitsCompleted} onClick={() => setMetric('visits_completed')} />
            <Kpi title="Opportunities" value={direct.opportunities} onClick={() => setMetric('opportunities')} />
            <Kpi title="Orders won" value={direct.ordersWon} onClick={() => setMetric('orders_direct')} />
            <Kpi
              title="Pending action points"
              value={direct.pendingActions}
              sub={`${direct.overdueActions} overdue`}
              tone={direct.overdueActions > 0 ? 'warn' : undefined}
              onClick={() => setMetric('actions_direct')}
            />
          </div>
        </Panel>
      ) : null}

      {showDist ? (
        <Panel title="Distributor sales">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-5">
            <Kpi title="Target" value={inr(distributor.target)} />
            <Kpi title="Achieved" value={inr(distributor.achieved)} onClick={() => setMetric('orders_distributor')} />
            <Kpi title="Achievement" value={pctText(distributor.achievementPct)} />
            <Kpi title="Gap" value={inr(distributor.gap)} tone={distributor.gap > 0 ? 'warn' : 'good'} />
            <Kpi title="Expected forecast" value={inr(distributor.forecast)} onClick={() => setMetric('forecast_distributor')} />
            <Kpi title="Active distributors" value={distributor.activeDistributors} onClick={() => setMetric('distributors_active')} />
            <Kpi title="Discussions planned" value={distributor.discussionsPlanned} onClick={() => setMetric('discussions_planned')} />
            <Kpi title="Discussions completed" value={distributor.discussionsCompleted} onClick={() => setMetric('discussions_completed')} />
            <Kpi title="Orders received" value={distributor.ordersReceived} onClick={() => setMetric('orders_distributor')} />
            <Kpi
              title="Pending commitments"
              value={distributor.pendingCommitments}
              sub={`${distributor.overdueCommitments} overdue`}
              tone={distributor.overdueCommitments > 0 ? 'warn' : undefined}
              onClick={() => setMetric('actions_distributor')}
            />
          </div>
        </Panel>
      ) : null}

      {showDirect && managers.length > 0 ? (
        <Panel title="Sales Manager performance (direct sales)">
          <DataTable
            rows={managers}
            columns={[
              { key: 'name', label: 'Sales Manager' },
              { key: 'visits', label: 'Visits', render: (m) => `${m.visitsDone}${m.visitsTarget != null ? ` / ${m.visitsTarget}` : ''}` },
              { key: 'opps', label: 'Opportunities', render: (m) => `${m.opportunities}${m.opportunitiesTarget != null ? ` / ${m.opportunitiesTarget}` : ''}` },
              { key: 'orders', label: 'Orders', render: (m) => `${m.orders}${m.ordersTarget != null ? ` / ${m.ordersTarget}` : ''}` },
              { key: 'sales', label: 'Sales', kind: 'money' },
              { key: 'salesTarget', label: 'Target', kind: 'money', render: (m) => (m.salesTarget == null ? '—' : inr(m.salesTarget)) },
              { key: 'achievementPct', label: 'Achievement', render: (m) => pctText(m.achievementPct) },
            ]}
          />
        </Panel>
      ) : null}

      <DrillDialog metric={metric} filters={filters} onClose={() => setMetric(null)} />
      {attributing ? <AttributionDialog meta={meta} month={filters.month} onClose={() => setAttributing(false)} /> : null}
    </div>
  )
}

function DrillDialog({ metric, filters, onClose }: { metric: string | null; filters: CrmFilters; onClose: () => void }) {
  const { data, error, isLoading } = useSWR(metric ? `/api/crm/drill${filterQs(filters)}&metric=${metric}` : null, fetcher)
  return (
    <Modal open={Boolean(metric)} onClose={onClose} title={data?.title ?? 'Details'} description="Records behind this number, using the filters currently applied." wide>
      {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
      {error ? <ErrorNote>{error.message}</ErrorNote> : null}
      {data ? <DataTable columns={data.columns} rows={data.rows} empty="No records for the selected filters." /> : null}
    </Modal>
  )
}

function AttributionDialog({ meta, month, onClose }: { meta: CrmMeta; month: string; onClose: () => void }) {
  const { data, error, isLoading, mutate } = useSWR(`/api/crm/orders${qs({ month, attribution: 'missing' })}`, fetcher)
  const orders: Row[] = data?.orders ?? []
  return (
    <Modal open onClose={onClose} title="Assign orders to a Sales Manager and channel" description={`Unassigned orders created in ${month}.`} wide>
      {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
      {error ? <ErrorNote>{error.message}</ErrorNote> : null}
      {!isLoading && orders.length === 0 ? <Empty>All orders in this month are assigned.</Empty> : null}
      <div className="flex flex-col gap-3">
        {orders.map((o) => (
          <AttributionRow key={o.id} order={o} meta={meta} onSaved={() => mutate()} />
        ))}
      </div>
    </Modal>
  )
}

function AttributionRow({ order, meta, onSaved }: { order: Row; meta: CrmMeta; onSaved: () => void }) {
  const isSm = meta.me.level === 'sales_manager'
  const [channel, setChannel] = useState('direct')
  const [manager, setManager] = useState(isSm ? meta.me.id : '')
  const [distributor, setDistributor] = useState('')
  const [region, setRegion] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function save() {
    setBusy(true)
    setErr('')
    try {
      await send('PATCH', '/api/crm/orders', {
        id: order.id,
        crm_channel: channel,
        crm_sales_manager_id: manager || null,
        crm_distributor_id: channel === 'distributor' ? distributor : null,
        crm_region: region || null,
      })
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-md border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-medium">
          {order.order_number} · {order.customer_name ?? '—'}
        </span>
        <span className="tabular-nums">{inr(order.total_order_value)}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="Channel">
          <select className={inputCls} value={channel} onChange={(e) => setChannel(e.target.value)}>
            <option value="direct">Direct</option>
            <option value="distributor">Distributor</option>
          </select>
        </Field>
        <Field label="Sales Manager">
          <select className={inputCls} value={manager} onChange={(e) => setManager(e.target.value)} disabled={isSm}>
            <option value="">{channel === 'distributor' ? 'Distributor default' : 'Select'}</option>
            {meta.salesManagers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>
        {channel === 'distributor' ? (
          <Field label="Distributor">
            <select className={inputCls} value={distributor} onChange={(e) => setDistributor(e.target.value)}>
              <option value="">Select</option>
              {meta.distributors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <Field label="Region">
            <input className={inputCls} value={region} onChange={(e) => setRegion(e.target.value)} placeholder="Optional" list="crm-regions" />
          </Field>
        )}
        <div className="flex items-end">
          <Button size="sm" onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </div>
      <datalist id="crm-regions">
        {meta.regions.map((r) => (
          <option key={r} value={r} />
        ))}
      </datalist>
      {err ? <ErrorNote>{err}</ErrorNote> : null}
    </div>
  )
}
