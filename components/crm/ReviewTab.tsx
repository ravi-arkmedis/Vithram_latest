'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { Button } from '@/components/ui/button'
import { addDaysStr, fetcher, fmtDate, inr, mondayOf, qs, send, type CrmFilters, type CrmMeta, type Row } from '@/lib/crm/client'
import { ActionEditor } from './DirectSalesTab'
import { DataTable, Empty, ErrorNote, Field, inputCls, Kpi, Panel, pctText, textareaCls } from './ui'

interface Props {
  meta: CrmMeta
  filters: CrmFilters
  type: 'weekly' | 'monthly'
}

type ActionDraft = { description: string; owner_id: string; due_date: string; priority: string }

export function ReviewTab({ meta, filters, type }: Props) {
  const privileged = meta.me.level !== 'sales_manager'
  const [weekStart, setWeekStart] = useState(mondayOf())
  const weekStartMonday = mondayOf(weekStart)
  const summaryKey =
    type === 'weekly'
      ? `/api/crm/reviews/summary${qs({ type, weekStart: weekStartMonday, salesManagerId: filters.salesManagerId })}`
      : `/api/crm/reviews/summary${qs({ type, month: filters.month, salesManagerId: filters.salesManagerId, region: filters.region })}`
  const summary = useSWR(summaryKey, fetcher)
  const history = useSWR(`/api/crm/reviews${qs({ type, salesManagerId: filters.salesManagerId })}`, fetcher)

  const [comments, setComments] = useState('')
  const [shortfall, setShortfall] = useState('')
  const [corrective, setCorrective] = useState('')
  const [actions, setActions] = useState<ActionDraft[]>([])
  const [err, setErr] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  const period =
    type === 'weekly'
      ? { start: weekStartMonday, end: addDaysStr(weekStartMonday, 6) }
      : { start: `${filters.month}-01`, end: addDaysStr(`${filters.month}-01`, 0) }
  const monthEnd = (() => {
    const [y, m] = filters.month.split('-').map(Number)
    return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
  })()

  async function save() {
    setBusy(true)
    setErr('')
    setNotice('')
    try {
      await send('POST', '/api/crm/reviews', {
        review_type: type,
        period_start: period.start,
        period_end: type === 'monthly' ? monthEnd : period.end,
        sales_manager_id: filters.salesManagerId || null,
        comments,
        shortfall_reasons: shortfall,
        corrective_actions: corrective,
        snapshot: summary.data ?? null,
        actions: actions.filter((a) => a.description.trim()),
      })
      setComments('')
      setShortfall('')
      setCorrective('')
      setActions([])
      setNotice('Review saved.')
      history.mutate()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {type === 'weekly' ? (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Week of (Monday)">
            <input type="date" className={`${inputCls} w-44`} value={weekStartMonday} onChange={(e) => e.target.value && setWeekStart(e.target.value)} />
          </Field>
          <span className="pb-2 text-sm text-muted-foreground">
            {fmtDate(weekStartMonday)} to {fmtDate(addDaysStr(weekStartMonday, 6))}
          </span>
        </div>
      ) : null}

      {summary.isLoading ? <p className="text-sm text-muted-foreground">Loading summary…</p> : null}
      {summary.error ? <ErrorNote>{summary.error.message}</ErrorNote> : null}
      {summary.data?.type === 'weekly' ? <WeeklySummary data={summary.data} /> : null}
      {summary.data?.type === 'monthly' ? <MonthlySummary data={summary.data} /> : null}

      <Panel title={type === 'weekly' ? 'Weekly review' : 'Monthly review'}>
        <div className="flex flex-col gap-3">
          <Field label="Review comments">
            <textarea className={textareaCls} value={comments} onChange={(e) => setComments(e.target.value)} />
          </Field>
          {type === 'monthly' ? (
            <>
              <Field label="Reasons for shortfall">
                <textarea className={textareaCls} value={shortfall} onChange={(e) => setShortfall(e.target.value)} />
              </Field>
              <Field label="Corrective actions">
                <textarea className={textareaCls} value={corrective} onChange={(e) => setCorrective(e.target.value)} />
              </Field>
            </>
          ) : null}
          {privileged ? (
            <ActionEditor meta={meta} actions={actions} onChange={setActions} />
          ) : (
            <p className="text-xs text-muted-foreground">Management assigns action points from reviews.</p>
          )}
          {err ? <ErrorNote>{err}</ErrorNote> : null}
          {notice ? <p className="text-sm text-emerald-700">{notice}</p> : null}
          <div className="flex justify-end">
            <Button onClick={save} disabled={busy}>
              {busy ? 'Saving…' : 'Save review'}
            </Button>
          </div>
        </div>
      </Panel>

      <Panel title="Review history">
        {history.error ? <ErrorNote>{history.error.message}</ErrorNote> : null}
        {(history.data?.reviews ?? []).length === 0 ? <Empty>No reviews saved yet.</Empty> : null}
        <div className="flex flex-col gap-3">
          {(history.data?.reviews ?? []).map((r: Row) => (
            <article key={r.id} className="rounded-md border p-3 text-sm">
              <header className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">
                  {fmtDate(r.period_start)} to {fmtDate(r.period_end)} · {r.manager_name}
                </span>
                <span className="text-xs text-muted-foreground">
                  By {r.reviewer_name} on {fmtDate(String(r.created_at).slice(0, 10))}
                </span>
              </header>
              {r.comments ? <p className="mt-2 whitespace-pre-wrap">{r.comments}</p> : null}
              {r.shortfall_reasons ? (
                <p className="mt-2 whitespace-pre-wrap">
                  <span className="font-medium">Shortfall: </span>
                  {r.shortfall_reasons}
                </p>
              ) : null}
              {r.corrective_actions ? (
                <p className="mt-2 whitespace-pre-wrap">
                  <span className="font-medium">Corrective actions: </span>
                  {r.corrective_actions}
                </p>
              ) : null}
              {(r.actions ?? []).length > 0 ? (
                <ul className="mt-2 list-disc pl-5">
                  {r.actions.map((a: Row) => (
                    <li key={a.id}>
                      {a.description} — {a.owner_name}, due {fmtDate(a.due_date)} ({String(a.status).replace('_', ' ')})
                    </li>
                  ))}
                </ul>
              ) : null}
            </article>
          ))}
        </div>
      </Panel>
    </div>
  )
}

function WeeklySummary({ data }: { data: Row }) {
  const d = data.direct
  const x = data.distributor
  const fc = (f: Row) => `${f.changes} change(s), net ${inr(f.netChange)}`
  return (
    <>
      <Panel title="Direct sales this week">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi title="Visits planned" value={d.visitsPlanned} />
          <Kpi title="Visits completed" value={d.visitsCompleted} />
          <Kpi title="Opportunities" value={d.opportunities} />
          <Kpi title="Quotations raised" value={d.quotationsRaised} />
          <Kpi title="Orders received" value={d.ordersReceived} sub={inr(d.ordersValue)} />
          <Kpi title="Pending actions" value={d.pendingActions} sub={`${d.overdueActions} overdue`} tone={d.overdueActions > 0 ? 'warn' : undefined} />
          <Kpi title="Forecast changes" value={d.forecast.changes} sub={fc(d.forecast)} />
        </div>
        <h3 className="mb-2 mt-4 text-sm font-semibold">Next week plan</h3>
        <DataTable
          rows={d.nextWeekPlan}
          empty="No visits planned for next week."
          columns={[
            { key: 'planned_date', label: 'Date', kind: 'date' },
            { key: 'party', label: 'Customer / prospect' },
            { key: 'purpose', label: 'Purpose' },
          ]}
        />
      </Panel>
      <Panel title="Distributor sales this week">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi title="Discussions planned" value={x.discussionsPlanned} />
          <Kpi title="Discussions completed" value={x.discussionsCompleted} />
          <Kpi title="Orders received" value={x.ordersReceived} sub={inr(x.ordersValue)} />
          <Kpi title="Pending commitments" value={x.pendingCommitments} sub={`${x.overdueCommitments} overdue`} tone={x.overdueCommitments > 0 ? 'warn' : undefined} />
          <Kpi title="Forecast changes" value={x.forecast.changes} sub={fc(x.forecast)} />
        </div>
        <h3 className="mb-2 mt-4 text-sm font-semibold">Next week discussions</h3>
        <DataTable
          rows={x.nextWeekPlan}
          empty="No discussions planned for next week."
          columns={[
            { key: 'planned_date', label: 'Date', kind: 'date' },
            { key: 'party', label: 'Distributor' },
          ]}
        />
      </Panel>
    </>
  )
}

function MonthlySummary({ data }: { data: Row }) {
  const o = data.summary.overall
  const dir = data.summary.direct
  const dist = data.summary.distributor
  return (
    <>
      <Panel title="Month summary">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
          <Kpi title="Target" value={inr(o.target)} />
          <Kpi title="Achieved" value={inr(o.achieved)} />
          <Kpi title="Achievement" value={pctText(o.achievementPct)} />
          <Kpi title="Shortfall" value={inr(data.shortfall)} tone={data.shortfall > 0 ? 'warn' : 'good'} />
          <Kpi title="Direct achieved" value={inr(dir.achieved)} sub={pctText(dir.achievementPct)} />
          <Kpi title="Distributor achieved" value={inr(dist.achieved)} sub={pctText(dist.achievementPct)} />
        </div>
      </Panel>
      <Panel title="Sales Manager-wise achievement">
        <DataTable
          rows={data.summary.managers ?? []}
          empty="No sales managers."
          columns={[
            { key: 'name', label: 'Sales Manager' },
            { key: 'salesTarget', label: 'Target', render: (r) => (r.salesTarget == null ? '—' : inr(r.salesTarget)) },
            { key: 'sales', label: 'Achieved', kind: 'money' },
            { key: 'achievementPct', label: 'Achievement', render: (r) => pctText(r.achievementPct) },
            { key: 'visitsDone', label: 'Visits done', render: (r) => (r.visitsTarget == null ? String(r.visitsDone) : `${r.visitsDone} / ${r.visitsTarget}`) },
            { key: 'opportunities', label: 'Opportunities', render: (r) => (r.opportunitiesTarget == null ? String(r.opportunities) : `${r.opportunities} / ${r.opportunitiesTarget}`) },
            { key: 'orders', label: 'Orders', render: (r) => (r.ordersTarget == null ? String(r.orders) : `${r.orders} / ${r.ordersTarget}`) },
          ]}
        />
      </Panel>
      <Panel title="Distributor-wise achievement">
        <DataTable
          rows={data.distributors}
          empty="No distributors."
          columns={[
            { key: 'name', label: 'Distributor' },
            { key: 'region', label: 'Region' },
            { key: 'target', label: 'Target', kind: 'money' },
            { key: 'achieved', label: 'Achieved', kind: 'money' },
            { key: 'achievementPct', label: 'Achievement', render: (r) => pctText(r.achievementPct) },
          ]}
        />
      </Panel>
      <Panel title="Product-wise sales">
        <DataTable
          rows={data.products}
          empty="No product-level sales or targets for this month."
          columns={[
            { key: 'code', label: 'Product code' },
            { key: 'name', label: 'Product' },
            { key: 'qty', label: 'Qty' },
            { key: 'value', label: 'Sales', kind: 'money' },
            { key: 'target', label: 'Target', kind: 'money' },
          ]}
        />
      </Panel>
      <Panel title="Forecast accuracy">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi title="Forecasted" value={inr(data.forecast.forecasted)} />
          <Kpi title="Achieved" value={inr(data.forecast.achieved)} />
          <Kpi title="Converted to orders" value={inr(data.forecast.converted)} />
          <Kpi title="Accuracy" value={pctText(data.forecast.accuracy)} sub={`Still open: ${inr(data.forecast.stillOpen)}`} />
        </div>
      </Panel>
    </>
  )
}
