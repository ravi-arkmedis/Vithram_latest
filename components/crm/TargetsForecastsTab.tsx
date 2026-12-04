'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { Button } from '@/components/ui/button'
import { fetcher, fmtDate, inr, label, qs, send, type CrmFilters, type CrmMeta, type Row } from '@/lib/crm/client'
import { DataTable, Empty, ErrorNote, Field, inputCls, Modal, Panel, StatusPill, textareaCls } from './ui'

interface Props {
  meta: CrmMeta
  filters: CrmFilters
}

export function TargetsForecastsTab({ meta, filters }: Props) {
  return (
    <div className="flex flex-col gap-4">
      <TargetsSection meta={meta} filters={filters} />
      <ForecastsSection meta={meta} filters={filters} />
    </div>
  )
}

function targetOwner(t: Row) {
  if (t.target_type === 'sales_manager') return t.manager_name ?? 'Sales Manager'
  if (t.target_type === 'distributor') return t.distributor_name ?? 'Distributor'
  return `${label(t.channel)} channel`
}

function TargetsSection({ meta, filters }: Props) {
  const privileged = meta.me.level !== 'sales_manager'
  const { data, error, mutate } = useSWR(`/api/crm/targets${qs({ month: filters.month })}`, fetcher)
  const [editing, setEditing] = useState<Row | 'new' | null>(null)
  const [history, setHistory] = useState<Row | null>(null)
  const [err, setErr] = useState('')
  const targets: Row[] = data?.targets ?? []

  async function remove(t: Row) {
    if (!window.confirm('Remove this target?')) return
    setErr('')
    try {
      await send('DELETE', `/api/crm/targets?id=${t.id}`)
      mutate()
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  return (
    <Panel
      title={`Targets · ${filters.month}`}
      action={
        privileged ? (
          <Button size="sm" onClick={() => setEditing('new')}>
            Set target
          </Button>
        ) : null
      }
    >
      {error ? <ErrorNote>{error.message}</ErrorNote> : null}
      {err ? <ErrorNote>{err}</ErrorNote> : null}
      <DataTable
        rows={targets}
        empty={privileged ? 'No targets set for this month.' : 'No targets have been set for you this month.'}
        columns={[
          { key: 'target_type', label: 'Type', render: (t) => label(t.target_type) },
          { key: 'owner', label: 'For', render: targetOwner as (r: Row) => string },
          { key: 'product', label: 'Product', render: (t) => (t.product ? `${t.product.product_code} · ${t.product.product_name}` : 'All products') },
          { key: 'amount', label: 'Target', kind: 'money' },
          { key: 'visits_target', label: 'Visits' },
          { key: 'opportunities_target', label: 'Opportunities' },
          { key: 'orders_target', label: 'Orders' },
          {
            key: 'ops',
            label: '',
            render: (t) =>
              privileged ? (
                <div className="flex gap-1">
                  <Button size="xs" variant="outline" onClick={() => setEditing(t)}>
                    Edit
                  </Button>
                  <Button size="xs" variant="outline" onClick={() => setHistory(t)}>
                    History
                  </Button>
                  <Button size="xs" variant="outline" onClick={() => remove(t)}>
                    Remove
                  </Button>
                </div>
              ) : null,
          },
        ]}
      />
      {editing ? (
        <TargetDialog
          meta={meta}
          month={filters.month}
          target={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            mutate()
          }}
        />
      ) : null}
      {history ? <HistoryDialog url={`/api/crm/targets?history=${history.id}`} title="Target history" onClose={() => setHistory(null)} /> : null}
    </Panel>
  )
}

function TargetDialog({ meta, month, target, onClose, onSaved }: { meta: CrmMeta; month: string; target: Row | null; onClose: () => void; onSaved: () => void }) {
  const t = target ?? {}
  const [form, setForm] = useState({
    target_type: t.target_type ?? 'sales_manager',
    sales_manager_id: t.sales_manager_id ?? '',
    distributor_id: t.distributor_id ?? '',
    channel: t.channel ?? 'direct',
    product_id: t.product_id ?? '',
    amount: t.amount ? String(t.amount) : '',
    visits_target: t.visits_target != null ? String(t.visits_target) : '',
    opportunities_target: t.opportunities_target != null ? String(t.opportunities_target) : '',
    orders_target: t.orders_target != null ? String(t.orders_target) : '',
  })
  const [err, setErr] = useState('')
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }))
  const locked = Boolean(target)

  async function save() {
    try {
      await send('POST', '/api/crm/targets', { ...form, month, amount: Number(form.amount) || 0 })
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  return (
    <Modal open onClose={onClose} title={target ? 'Edit target' : 'Set target'} description={`Month: ${month}`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Target type">
          <select className={inputCls} value={form.target_type} onChange={(e) => set('target_type', e.target.value)} disabled={locked}>
            <option value="sales_manager">Sales Manager</option>
            <option value="distributor">Distributor</option>
            <option value="channel">Channel</option>
          </select>
        </Field>
        {form.target_type === 'sales_manager' ? (
          <Field label="Sales Manager">
            <select className={inputCls} value={form.sales_manager_id} onChange={(e) => set('sales_manager_id', e.target.value)} disabled={locked}>
              <option value="">Select</option>
              {meta.salesManagers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        {form.target_type === 'distributor' ? (
          <Field label="Distributor">
            <select className={inputCls} value={form.distributor_id} onChange={(e) => set('distributor_id', e.target.value)} disabled={locked}>
              <option value="">Select</option>
              {meta.distributors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        {form.target_type === 'channel' ? (
          <Field label="Channel">
            <select className={inputCls} value={form.channel} onChange={(e) => set('channel', e.target.value)} disabled={locked}>
              <option value="direct">Direct</option>
              <option value="distributor">Distributor</option>
            </select>
          </Field>
        ) : null}
        <Field label="Product (optional)">
          <select className={inputCls} value={form.product_id} onChange={(e) => set('product_id', e.target.value)} disabled={locked}>
            <option value="">All products</option>
            {meta.products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.product_code} · {p.product_name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Target amount (INR)">
          <input type="number" min={0} className={inputCls} value={form.amount} onChange={(e) => set('amount', e.target.value)} />
        </Field>
        {form.target_type === 'sales_manager' ? (
          <>
            <Field label="Visits target">
              <input type="number" min={0} className={inputCls} value={form.visits_target} onChange={(e) => set('visits_target', e.target.value)} />
            </Field>
            <Field label="Opportunities target">
              <input type="number" min={0} className={inputCls} value={form.opportunities_target} onChange={(e) => set('opportunities_target', e.target.value)} />
            </Field>
            <Field label="Orders target">
              <input type="number" min={0} className={inputCls} value={form.orders_target} onChange={(e) => set('orders_target', e.target.value)} />
            </Field>
          </>
        ) : null}
      </div>
      {err ? <ErrorNote>{err}</ErrorNote> : null}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
        <Button onClick={save}>Save target</Button>
      </div>
    </Modal>
  )
}

function ForecastsSection({ meta, filters }: Props) {
  const { data, error, mutate } = useSWR(`/api/crm/forecasts${qs({ month: filters.month, salesManagerId: filters.salesManagerId, channel: filters.channel === 'all' ? '' : filters.channel })}`, fetcher)
  const [editing, setEditing] = useState<Row | 'new' | null>(null)
  const [history, setHistory] = useState<Row | null>(null)
  const [err, setErr] = useState('')
  const forecasts: Row[] = data?.forecasts ?? []

  async function setStatus(f: Row, status: string) {
    setErr('')
    try {
      await send('PATCH', '/api/crm/forecasts', { id: f.id, status })
      mutate()
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  return (
    <Panel
      title={`Forecasts · ${filters.month}`}
      action={
        <Button size="sm" onClick={() => setEditing('new')}>
          Add forecast
        </Button>
      }
    >
      {error ? <ErrorNote>{error.message}</ErrorNote> : null}
      {err ? <ErrorNote>{err}</ErrorNote> : null}
      <DataTable
        rows={forecasts}
        empty="No forecasts for this month."
        columns={[
          { key: 'channel', label: 'Channel', render: (f) => label(f.channel) },
          { key: 'party', label: 'Customer / distributor' },
          { key: 'description', label: 'Description', render: (f) => <span className="block max-w-xs whitespace-normal">{f.description ?? '—'}</span> },
          { key: 'manager_name', label: 'Sales Manager' },
          { key: 'amount', label: 'Amount', kind: 'money' },
          { key: 'expected_closing_date', label: 'Closing', kind: 'date' },
          { key: 'confidence', label: 'Confidence', render: (f) => label(f.confidence) },
          { key: 'quotation', label: 'Quotation', render: (f) => f.quotation?.sq_number ?? '—' },
          { key: 'status', label: 'Status', render: (f) => (f.converted && f.status === 'open' ? <StatusPill value="won" /> : <StatusPill value={f.status} />) },
          {
            key: 'ops',
            label: '',
            render: (f) => (
              <div className="flex flex-wrap gap-1">
                {f.status === 'open' ? (
                  <>
                    <Button size="xs" variant="outline" onClick={() => setEditing(f)}>
                      Edit
                    </Button>
                    <Button size="xs" variant="outline" onClick={() => setStatus(f, 'won')}>
                      Won
                    </Button>
                    <Button size="xs" variant="outline" onClick={() => setStatus(f, 'lost')}>
                      Lost
                    </Button>
                    <Button size="xs" variant="outline" onClick={() => setStatus(f, 'dropped')}>
                      Drop
                    </Button>
                  </>
                ) : null}
                <Button size="xs" variant="outline" onClick={() => setHistory(f)}>
                  History
                </Button>
              </div>
            ),
          },
        ]}
      />
      {editing ? (
        <ForecastDialog
          meta={meta}
          month={filters.month}
          forecast={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            mutate()
          }}
        />
      ) : null}
      {history ? <HistoryDialog url={`/api/crm/forecasts?history=${history.id}`} title="Forecast history" onClose={() => setHistory(null)} /> : null}
    </Panel>
  )
}

function ForecastDialog({ meta, month, forecast, onClose, onSaved }: { meta: CrmMeta; month: string; forecast: Row | null; onClose: () => void; onSaved: () => void }) {
  const f = forecast ?? {}
  const isSm = meta.me.level === 'sales_manager'
  const quotes = useSWR(forecast ? null : '/api/crm/quotations', fetcher)
  const [form, setForm] = useState({
    channel: f.channel ?? 'direct',
    customer_id: f.customer_id ?? '',
    distributor_id: f.distributor_id ?? '',
    sales_manager_id: f.sales_manager_id ?? (isSm ? meta.me.id : ''),
    quotation_id: f.quotation_id ?? '',
    description: f.description ?? '',
    amount: f.amount ? String(f.amount) : '',
    expected_closing_date: f.expected_closing_date ?? '',
    confidence: f.confidence ?? 'medium',
  })
  const [err, setErr] = useState('')
  const set = (k: string, v: string) => setForm((x) => ({ ...x, [k]: v }))

  async function save() {
    try {
      const body = { ...form, month, amount: Number(form.amount) || 0, sales_manager_id: form.sales_manager_id || undefined }
      if (forecast) {
        await send('PATCH', '/api/crm/forecasts', {
          id: forecast.id,
          amount: body.amount,
          expected_closing_date: form.expected_closing_date,
          confidence: form.confidence,
          description: form.description,
        })
      } else {
        await send('POST', '/api/crm/forecasts', body)
      }
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  return (
    <Modal open onClose={onClose} title={forecast ? 'Edit forecast' : 'Add forecast'} description="Each change is recorded in the forecast history.">
      <div className="grid gap-3 sm:grid-cols-2">
        {!forecast ? (
          <>
            <Field label="Channel">
              <select className={inputCls} value={form.channel} onChange={(e) => set('channel', e.target.value)}>
                <option value="direct">Direct</option>
                <option value="distributor">Distributor</option>
              </select>
            </Field>
            {form.channel === 'distributor' ? (
              <Field label="Distributor">
                <select className={inputCls} value={form.distributor_id} onChange={(e) => set('distributor_id', e.target.value)}>
                  <option value="">Select</option>
                  {meta.distributors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <Field label="Customer">
                <select className={inputCls} value={form.customer_id} onChange={(e) => set('customer_id', e.target.value)}>
                  <option value="">Select customer</option>
                  {meta.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.customer_name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="Sales Manager">
              <select className={inputCls} value={form.sales_manager_id} onChange={(e) => set('sales_manager_id', e.target.value)} disabled={isSm}>
                <option value="">Me</option>
                {meta.salesManagers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </Field>
            {form.channel === 'direct' ? (
              <Field label="Linked quotation (optional)" hint="A quotation can sit in only one open forecast.">
                <select className={inputCls} value={form.quotation_id} onChange={(e) => set('quotation_id', e.target.value)}>
                  <option value="">None</option>
                  {(quotes.data?.quotations ?? [])
                    .filter((q: Row) => !q.order_id)
                    .map((q: Row) => (
                      <option key={q.id} value={q.id}>
                        {q.sq_number} · {q.buyer_name} · {inr(q.total_amount)}
                      </option>
                    ))}
                </select>
              </Field>
            ) : null}
          </>
        ) : null}
        <Field label="Amount (INR)">
          <input type="number" min={0} className={inputCls} value={form.amount} onChange={(e) => set('amount', e.target.value)} />
        </Field>
        <Field label="Expected closing date">
          <input type="date" className={inputCls} value={form.expected_closing_date} onChange={(e) => set('expected_closing_date', e.target.value)} />
        </Field>
        <Field label="Confidence">
          <select className={inputCls} value={form.confidence} onChange={(e) => set('confidence', e.target.value)}>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </Field>
        <Field label="Description" className="sm:col-span-2">
          <textarea className={textareaCls} value={form.description} onChange={(e) => set('description', e.target.value)} />
        </Field>
      </div>
      {err ? <ErrorNote>{err}</ErrorNote> : null}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
        <Button onClick={save}>Save forecast</Button>
      </div>
    </Modal>
  )
}

function HistoryDialog({ url, title, onClose }: { url: string; title: string; onClose: () => void }) {
  const { data, error, isLoading } = useSWR(url, fetcher)
  const rows: Row[] = data?.history ?? []
  return (
    <Modal open onClose={onClose} title={title} wide>
      {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
      {error ? <ErrorNote>{error.message}</ErrorNote> : null}
      {data && rows.length === 0 ? <Empty>No history recorded.</Empty> : null}
      <div className="flex flex-col gap-2">
        {rows.map((h) => (
          <div key={h.id} className="rounded-md border p-3 text-sm">
            <div className="flex flex-wrap justify-between gap-2">
              <span className="font-medium">{label(h.action)}</span>
              <span className="text-xs text-muted-foreground">
                {h.changed_by_name} · {fmtDate(String(h.changed_at).slice(0, 10))}
              </span>
            </div>
            <ChangeSummary oldData={h.old_data} newData={h.new_data} />
          </div>
        ))}
      </div>
    </Modal>
  )
}

const TRACKED = ['amount', 'expected_closing_date', 'confidence', 'status', 'description', 'visits_target', 'opportunities_target', 'orders_target']

function ChangeSummary({ oldData, newData }: { oldData: Row | null; newData: Row | null }) {
  const fmt = (k: string, v: unknown) => (k === 'amount' ? inr(v) : v === null || v === undefined || v === '' ? '—' : String(v))
  const changes = TRACKED.filter((k) => (oldData?.[k] ?? null) !== (newData?.[k] ?? null)).map((k) => (
    <li key={k}>
      {label(k)}: {oldData ? `${fmt(k, oldData[k])} → ` : ''}
      {fmt(k, newData?.[k])}
    </li>
  ))
  return changes.length ? <ul className="mt-1 list-disc pl-5 text-muted-foreground">{changes}</ul> : null
}
