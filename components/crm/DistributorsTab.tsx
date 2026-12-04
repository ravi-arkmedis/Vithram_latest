'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { Button } from '@/components/ui/button'
import { fetcher, fmtDate, qs, send, todayStr, type CrmFilters, type CrmMeta, type Row } from '@/lib/crm/client'
import { ActionEditor } from './DirectSalesTab'
import { DataTable, ErrorNote, Field, inputCls, Modal, Panel, StatusPill, textareaCls } from './ui'

interface Props {
  meta: CrmMeta
  filters: CrmFilters
  onMetaChange: () => void
}

export function DistributorsTab({ meta, filters, onMetaChange }: Props) {
  const privileged = meta.me.level !== 'sales_manager'
  const dist = useSWR('/api/crm/distributors', fetcher)
  const disc = useSWR(`/api/crm/discussions${qs({ month: filters.month, salesManagerId: filters.salesManagerId })}`, fetcher)
  const perf = useSWR(
    `/api/crm/distributor-performance${qs({ month: filters.month, salesManagerId: filters.salesManagerId, region: filters.region })}`,
    fetcher,
  )
  const [editing, setEditing] = useState<Row | 'new' | null>(null)
  const [discussing, setDiscussing] = useState<Row | 'new' | null>(null)

  const distributors: Row[] = dist.data?.distributors ?? []
  const performance: Row[] = perf.data?.rows ?? []
  const discussions: Row[] = disc.data?.discussions ?? []

  return (
    <div className="flex flex-col gap-4">
      <Panel
        title="Distributors"
        action={
          privileged ? (
            <Button size="sm" onClick={() => setEditing('new')}>
              Add distributor
            </Button>
          ) : null
        }
      >
        {dist.error ? <ErrorNote>{dist.error.message}</ErrorNote> : null}
        <DataTable
          rows={distributors}
          empty={privileged ? 'No distributors yet. Add the first one.' : 'No distributors are assigned to you.'}
          columns={[
            { key: 'name', label: 'Distributor' },
            { key: 'contact_person', label: 'Contact' },
            { key: 'mobile', label: 'Mobile' },
            { key: 'region', label: 'Region' },
            { key: 'manager_name', label: 'Sales Manager' },
            { key: 'product_categories', label: 'Categories', render: (d) => (d.product_categories ?? []).join(', ') || '—' },
            { key: 'monthly_target', label: 'Monthly target', kind: 'money' },
            { key: 'status', label: 'Status', kind: 'status' },
            {
              key: 'actions',
              label: '',
              render: (d) => (
                <div className="flex gap-1">
                  <Button size="xs" variant="outline" onClick={() => setDiscussing({ distributor_id: d.id })}>
                    Log discussion
                  </Button>
                  {privileged ? (
                    <Button size="xs" variant="outline" onClick={() => setEditing(d)}>
                      Edit
                    </Button>
                  ) : null}
                </div>
              ),
            },
          ]}
        />
      </Panel>

      <Panel title="Distributor performance">
        {perf.error ? <ErrorNote>{perf.error.message}</ErrorNote> : null}
        <DataTable
          rows={performance}
          empty="No distributors to show for these filters."
          columns={[
            { key: 'name', label: 'Distributor' },
            { key: 'target', label: 'Target', kind: 'money' },
            { key: 'actual', label: 'Actual', kind: 'money' },
            {
              key: 'achievement',
              label: 'Achievement',
              render: (r) => (
                <div className="flex min-w-28 items-center gap-2">
                  <div
                    className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
                    role="progressbar"
                    aria-label={`${r.name} achievement`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.min(r.achievement ?? 0, 100)}
                  >
                    <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(r.achievement ?? 0, 100)}%` }} />
                  </div>
                  <span className="w-12 text-right text-xs tabular-nums">{r.achievement == null ? '—' : `${r.achievement}%`}</span>
                </div>
              ),
            },
            { key: 'forecast', label: 'Forecast', kind: 'money' },
            { key: 'gap', label: 'Gap', kind: 'money' },
            { key: 'open_orders', label: 'Open orders' },
            { key: 'pending_actions', label: 'Pending actions' },
            { key: 'last_discussion', label: 'Last discussion', kind: 'date' },
          ]}
        />
      </Panel>

      <Panel
        title="Weekly discussions"
        action={
          <Button size="sm" variant="outline" onClick={() => setDiscussing('new')}>
            New discussion
          </Button>
        }
      >
        {disc.error ? <ErrorNote>{disc.error.message}</ErrorNote> : null}
        <DataTable
          rows={discussions}
          empty="No discussions in this month."
          onRow={(d) => setDiscussing(d)}
          columns={[
            { key: 'discussion_date', label: 'Date', kind: 'date' },
            { key: 'party', label: 'Distributor' },
            { key: 'manager_name', label: 'Sales Manager' },
            { key: 'previous_week_sales', label: 'Last week sales', kind: 'money' },
            { key: 'current_orders', label: 'Current orders', kind: 'money' },
            { key: 'expected_business', label: 'Expected business', kind: 'money' },
            { key: 'next_discussion_date', label: 'Next discussion', kind: 'date' },
            { key: 'status', label: 'Status', kind: 'status' },
          ]}
        />
      </Panel>

      {editing ? (
        <DistributorDialog
          meta={meta}
          distributor={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            dist.mutate()
            onMetaChange()
          }}
        />
      ) : null}
      {discussing ? (
        <DiscussionDialog
          meta={meta}
          distributors={distributors}
          discussion={discussing === 'new' ? null : discussing}
          onClose={() => setDiscussing(null)}
          onSaved={() => {
            setDiscussing(null)
            disc.mutate()
          }}
        />
      ) : null}
    </div>
  )
}

function DistributorDialog({ meta, distributor, onClose, onSaved }: { meta: CrmMeta; distributor: Row | null; onClose: () => void; onSaved: () => void }) {
  const d = distributor ?? {}
  const [form, setForm] = useState({
    name: d.name ?? '',
    contact_person: d.contact_person ?? '',
    mobile: d.mobile ?? '',
    email: d.email ?? '',
    region: d.region ?? '',
    assigned_sales_manager_id: d.assigned_sales_manager_id ?? '',
    product_categories: (d.product_categories ?? []).join(', '),
    status: d.status ?? 'active',
    monthly_target: d.monthly_target ? String(d.monthly_target) : '',
  })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }))

  async function save() {
    setBusy(true)
    setErr('')
    try {
      const body = { ...form, monthly_target: Number(form.monthly_target) || 0, assigned_sales_manager_id: form.assigned_sales_manager_id || null }
      if (distributor) await send('PATCH', '/api/crm/distributors', { id: distributor.id, ...body })
      else await send('POST', '/api/crm/distributors', body)
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={distributor ? 'Edit distributor' : 'Add distributor'}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2">
          <input className={inputCls} value={form.name} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field label="Contact person">
          <input className={inputCls} value={form.contact_person} onChange={(e) => set('contact_person', e.target.value)} />
        </Field>
        <Field label="Mobile">
          <input className={inputCls} value={form.mobile} onChange={(e) => set('mobile', e.target.value)} />
        </Field>
        <Field label="Email">
          <input type="email" className={inputCls} value={form.email} onChange={(e) => set('email', e.target.value)} />
        </Field>
        <Field label="Region">
          <input className={inputCls} list="crm-regions-dist" value={form.region} onChange={(e) => set('region', e.target.value)} />
          <datalist id="crm-regions-dist">
            {meta.regions.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </Field>
        <Field label="Assigned Sales Manager">
          <select className={inputCls} value={form.assigned_sales_manager_id} onChange={(e) => set('assigned_sales_manager_id', e.target.value)}>
            <option value="">Unassigned</option>
            {meta.salesManagers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Status">
          <select className={inputCls} value={form.status} onChange={(e) => set('status', e.target.value)}>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </Field>
        <Field label="Product categories" hint="Comma separated">
          <input className={inputCls} value={form.product_categories} onChange={(e) => set('product_categories', e.target.value)} />
        </Field>
        <Field label="Monthly target (INR)">
          <input type="number" min={0} className={inputCls} value={form.monthly_target} onChange={(e) => set('monthly_target', e.target.value)} />
        </Field>
      </div>
      {err ? <ErrorNote>{err}</ErrorNote> : null}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
        <Button onClick={save} disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </Modal>
  )
}

function DiscussionDialog({
  meta,
  distributors,
  discussion,
  onClose,
  onSaved,
}: {
  meta: CrmMeta
  distributors: Row[]
  discussion: Row | null
  onClose: () => void
  onSaved: () => void
}) {
  const d = discussion ?? {}
  const existing = Boolean(d.id)
  const [form, setForm] = useState({
    distributor_id: d.distributor_id ?? '',
    discussion_date: d.discussion_date ?? todayStr(),
    status: d.status === 'planned' ? 'completed' : (d.status ?? 'completed'),
    previous_week_sales: d.previous_week_sales ? String(d.previous_week_sales) : '',
    current_orders: d.current_orders ? String(d.current_orders) : '',
    expected_business: d.expected_business ? String(d.expected_business) : '',
    pending_requirements: d.pending_requirements ?? '',
    market_feedback: d.market_feedback ?? '',
    competitor_info: d.competitor_info ?? '',
    summary: d.summary ?? '',
    next_discussion_date: d.next_discussion_date ?? '',
  })
  const [actions, setActions] = useState<{ description: string; owner_id: string; due_date: string; priority: string }[]>([])
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }))

  async function save() {
    setBusy(true)
    setErr('')
    try {
      await send('POST', '/api/crm/discussions', {
        ...form,
        id: d.id,
        previous_week_sales: Number(form.previous_week_sales) || 0,
        current_orders: Number(form.current_orders) || 0,
        expected_business: Number(form.expected_business) || 0,
        actions: actions.filter((a) => a.description.trim()),
      })
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={existing ? 'Distributor discussion' : 'Log distributor discussion'}
      description={existing && d.status === 'planned' ? `Planned for ${fmtDate(d.discussion_date)}. Saving completes it.` : undefined}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Distributor">
          <select className={inputCls} value={form.distributor_id} onChange={(e) => set('distributor_id', e.target.value)} disabled={existing}>
            <option value="">Select distributor</option>
            {distributors.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Discussion date">
          <input type="date" className={inputCls} value={form.discussion_date} onChange={(e) => set('discussion_date', e.target.value)} />
        </Field>
        <Field label="Previous week sales (INR)">
          <input type="number" min={0} className={inputCls} value={form.previous_week_sales} onChange={(e) => set('previous_week_sales', e.target.value)} />
        </Field>
        <Field label="Current orders (INR)">
          <input type="number" min={0} className={inputCls} value={form.current_orders} onChange={(e) => set('current_orders', e.target.value)} />
        </Field>
        <Field label="Expected business (INR)">
          <input type="number" min={0} className={inputCls} value={form.expected_business} onChange={(e) => set('expected_business', e.target.value)} />
        </Field>
        <Field label="Next discussion date">
          <input type="date" className={inputCls} value={form.next_discussion_date} onChange={(e) => set('next_discussion_date', e.target.value)} />
        </Field>
        <Field label="Pending requirements" className="sm:col-span-2">
          <textarea className={textareaCls} value={form.pending_requirements} onChange={(e) => set('pending_requirements', e.target.value)} />
        </Field>
        <Field label="Market feedback">
          <textarea className={textareaCls} value={form.market_feedback} onChange={(e) => set('market_feedback', e.target.value)} />
        </Field>
        <Field label="Competitor information">
          <textarea className={textareaCls} value={form.competitor_info} onChange={(e) => set('competitor_info', e.target.value)} />
        </Field>
        <Field label="Discussion summary" className="sm:col-span-2">
          <textarea className={textareaCls} value={form.summary} onChange={(e) => set('summary', e.target.value)} />
        </Field>
      </div>
      <ActionEditor meta={meta} actions={actions} onChange={setActions} />
      {d.status ? (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          Current status: <StatusPill value={d.status} />
        </p>
      ) : null}
      {err ? <ErrorNote>{err}</ErrorNote> : null}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
        <Button onClick={save} disabled={busy}>
          {busy ? 'Saving…' : 'Save discussion'}
        </Button>
      </div>
    </Modal>
  )
}
