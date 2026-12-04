'use client'

import { useState } from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { Button } from '@/components/ui/button'
import { OUTCOMES, fetcher, fmtDate, inr, label, qs, send, todayStr, type CrmFilters, type CrmMeta, type Row } from '@/lib/crm/client'
import { DataTable, Empty, ErrorNote, Field, inputCls, Modal, Panel, StatusPill, textareaCls } from './ui'

interface Props {
  meta: CrmMeta
  filters: CrmFilters
}

type ActionDraft = { description: string; owner_id: string; due_date: string; priority: string }

export function DirectSalesTab({ meta, filters }: Props) {
  const key = `/api/crm/visits${qs({ month: filters.month, salesManagerId: filters.salesManagerId, region: filters.region })}`
  const { data, error, isLoading, mutate } = useSWR(key, fetcher)
  const [status, setStatus] = useState('')
  const [view, setView] = useState<'list' | 'calendar'>('list')
  const [planning, setPlanning] = useState(false)
  const [outputFor, setOutputFor] = useState<Row | null>(null)
  const [reschedule, setReschedule] = useState<Row | null>(null)
  const [detail, setDetail] = useState<Row | null>(null)
  const [actionError, setActionError] = useState('')

  const visits: Row[] = (data?.visits ?? []).filter((v: Row) => !status || v.status === status)

  async function cancelVisit(v: Row) {
    if (!window.confirm(`Cancel the visit to ${v.party}?`)) return
    setActionError('')
    try {
      await send('PATCH', '/api/crm/visits', { id: v.id, action: 'cancel' })
      mutate()
    } catch (e) {
      setActionError((e as Error).message)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Panel
        title="Customer visits"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Filter by status" className={`${inputCls} w-40`} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              {['planned', 'completed', 'rescheduled', 'cancelled'].map((s) => (
                <option key={s} value={s}>
                  {label(s)}
                </option>
              ))}
            </select>
            <div className="flex overflow-hidden rounded-md border" role="group" aria-label="Visit view">
              <Button size="sm" variant={view === 'list' ? 'default' : 'ghost'} className="rounded-none" aria-pressed={view === 'list'} onClick={() => setView('list')}>
                List
              </Button>
              <Button size="sm" variant={view === 'calendar' ? 'default' : 'ghost'} className="rounded-none" aria-pressed={view === 'calendar'} onClick={() => setView('calendar')}>
                Calendar
              </Button>
            </div>
            <Button size="sm" onClick={() => setPlanning(true)}>
              Plan visit
            </Button>
          </div>
        }
      >
        {actionError ? <ErrorNote>{actionError}</ErrorNote> : null}
        {isLoading ? <p className="text-sm text-muted-foreground">Loading visits…</p> : null}
        {error ? <ErrorNote>{error.message}</ErrorNote> : null}
        {data && view === 'calendar' ? <VisitCalendar month={filters.month} visits={visits} onSelect={setDetail} /> : null}
        {data && view === 'list' ? (
          <DataTable
            rows={visits}
            empty="No visits in this month. Use Plan visit to add one."
            onRow={setDetail}
            columns={[
              { key: 'planned_date', label: 'Date', kind: 'date' },
              { key: 'party', label: 'Customer / prospect' },
              { key: 'manager_name', label: 'Sales Manager' },
              { key: 'purpose', label: 'Purpose' },
              { key: 'expected_value', label: 'Expected value', kind: 'money' },
              { key: 'status', label: 'Status', kind: 'status' },
              {
                key: 'outcome',
                label: 'Outcome',
                render: (v) => (v.output ? label(v.output.outcome) : '—'),
              },
              {
                key: 'actions',
                label: '',
                render: (v) => (
                  <div className="flex flex-wrap gap-1" onClick={(e) => e.stopPropagation()}>
                    {v.status !== 'cancelled' ? (
                      <Button size="xs" variant="outline" onClick={() => setOutputFor(v)}>
                        {v.output ? 'Edit output' : 'Record output'}
                      </Button>
                    ) : null}
                    {v.status === 'planned' || v.status === 'rescheduled' ? (
                      <>
                        <Button size="xs" variant="outline" onClick={() => setReschedule(v)}>
                          Reschedule
                        </Button>
                        <Button size="xs" variant="outline" onClick={() => cancelVisit(v)}>
                          Cancel
                        </Button>
                      </>
                    ) : null}
                  </div>
                ),
              },
            ]}
          />
        ) : null}
      </Panel>

      {planning ? <PlanVisitDialog meta={meta} onClose={() => setPlanning(false)} onSaved={() => { setPlanning(false); mutate() }} /> : null}
      {outputFor ? <VisitOutputDialog meta={meta} visit={outputFor} onClose={() => setOutputFor(null)} onSaved={() => { setOutputFor(null); mutate() }} /> : null}
      {reschedule ? <RescheduleDialog visit={reschedule} onClose={() => setReschedule(null)} onSaved={() => { setReschedule(null); mutate() }} /> : null}
      {detail ? <VisitDetail visit={detail} onClose={() => setDetail(null)} /> : null}
    </div>
  )
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function VisitCalendar({ month, visits, onSelect }: { month: string; visits: Row[]; onSelect: (v: Row) => void }) {
  const [y, m] = month.split('-').map(Number)
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const leading = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7
  const today = todayStr()
  const byDate = new Map<string, Row[]>()
  for (const v of visits) {
    const list = byDate.get(v.planned_date) ?? []
    list.push(v)
    byDate.set(v.planned_date, list)
  }
  const cells: (number | null)[] = [...Array(leading).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)]
  while (cells.length % 7 !== 0) cells.push(null)

  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[56rem] grid-cols-7 gap-px rounded-md border bg-border" role="grid" aria-label={`Visits calendar for ${month}`}>
        {WEEKDAYS.map((d) => (
          <div key={d} role="columnheader" className="bg-muted px-2 py-1.5 text-xs font-medium text-muted-foreground">
            {d}
          </div>
        ))}
        {cells.map((day, i) => {
          if (day === null) return <div key={`blank-${i}`} className="min-h-24 bg-muted/40" />
          const date = `${month}-${String(day).padStart(2, '0')}`
          const items = byDate.get(date) ?? []
          return (
            <div key={date} role="gridcell" className="flex min-h-24 flex-col gap-1 bg-background p-1.5">
              <span className={`text-xs ${date === today ? 'font-semibold text-foreground underline' : 'text-muted-foreground'}`}>{day}</span>
              {items.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onSelect(v)}
                  title={`${v.party} · ${label(v.status)}`}
                  className={`truncate rounded border bg-muted px-1.5 py-0.5 text-left text-xs hover:bg-accent ${v.status === 'cancelled' ? 'text-muted-foreground line-through' : ''} ${v.status === 'completed' ? 'font-medium' : ''}`}
                >
                  {v.party}
                </button>
              ))}
            </div>
          )
        })}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Bold = completed, struck through = cancelled. Select a visit to see details.</p>
    </div>
  )
}

function PlanVisitDialog({ meta, onClose, onSaved }: { meta: CrmMeta; onClose: () => void; onSaved: () => void }) {
  const isSm = meta.me.level === 'sales_manager'
  const [isProspect, setIsProspect] = useState(false)
  const [form, setForm] = useState({
    customer_id: '',
    prospect_name: '',
    contact_person: '',
    location: '',
    region: '',
    planned_date: todayStr(),
    purpose: '',
    expected_value: '',
    remarks: '',
    sales_manager_id: isSm ? meta.me.id : '',
  })
  const [productIds, setProductIds] = useState<string[]>([])
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }))

  async function save() {
    setBusy(true)
    setErr('')
    try {
      await send('POST', '/api/crm/visits', {
        ...form,
        customer_id: isProspect ? null : form.customer_id,
        prospect_name: isProspect ? form.prospect_name : null,
        expected_value: Number(form.expected_value) || 0,
        sales_manager_id: form.sales_manager_id || undefined,
        product_ids: productIds,
      })
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title="Plan a customer visit">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex gap-4 text-sm sm:col-span-2">
          <label className="flex items-center gap-2">
            <input type="radio" checked={!isProspect} onChange={() => setIsProspect(false)} /> Existing customer
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" checked={isProspect} onChange={() => setIsProspect(true)} /> New prospect
          </label>
        </div>
        {isProspect ? (
          <Field label="Prospect name">
            <input className={inputCls} value={form.prospect_name} onChange={(e) => set('prospect_name', e.target.value)} />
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
        <Field label="Planned date">
          <input type="date" className={inputCls} value={form.planned_date} onChange={(e) => set('planned_date', e.target.value)} />
        </Field>
        <Field label="Contact person">
          <input className={inputCls} value={form.contact_person} onChange={(e) => set('contact_person', e.target.value)} />
        </Field>
        <Field label="Location">
          <input className={inputCls} value={form.location} onChange={(e) => set('location', e.target.value)} />
        </Field>
        <Field label="Region">
          <input className={inputCls} list="crm-regions-visit" value={form.region} onChange={(e) => set('region', e.target.value)} />
          <datalist id="crm-regions-visit">
            {meta.regions.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </Field>
        <Field label="Expected value (INR)">
          <input type="number" min={0} className={inputCls} value={form.expected_value} onChange={(e) => set('expected_value', e.target.value)} />
        </Field>
        <Field label="Purpose of visit">
          <input className={inputCls} value={form.purpose} onChange={(e) => set('purpose', e.target.value)} />
        </Field>
        <ProductPicker className="sm:col-span-2" label="Products of interest" meta={meta} value={productIds} onChange={setProductIds} />
        <Field label="Remarks" className="sm:col-span-2">
          <textarea className={textareaCls} value={form.remarks} onChange={(e) => set('remarks', e.target.value)} />
        </Field>
      </div>
      {err ? <ErrorNote>{err}</ErrorNote> : null}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
        <Button onClick={save} disabled={busy}>
          {busy ? 'Saving…' : 'Plan visit'}
        </Button>
      </div>
    </Modal>
  )
}

export function ProductPicker({
  meta,
  value,
  onChange,
  label: text,
  className,
}: {
  meta: CrmMeta
  value: string[]
  onChange: (ids: string[]) => void
  label: string
  className?: string
}) {
  const [q, setQ] = useState('')
  const shown = meta.products.filter((p) => !q || `${p.product_code} ${p.product_name}`.toLowerCase().includes(q.toLowerCase())).slice(0, 50)
  return (
    <div className={`flex flex-col gap-1.5 text-sm ${className ?? ''}`}>
      <span className="font-medium">
        {text} {value.length > 0 ? <span className="text-muted-foreground">({value.length} selected)</span> : null}
      </span>
      <input className={inputCls} placeholder="Search products" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="max-h-36 overflow-y-auto rounded-md border p-2">
        {shown.length === 0 ? <p className="text-xs text-muted-foreground">No matching products.</p> : null}
        {shown.map((p) => (
          <label key={p.id} className="flex items-center gap-2 py-0.5">
            <input
              type="checkbox"
              checked={value.includes(p.id)}
              onChange={(e) => onChange(e.target.checked ? [...value, p.id] : value.filter((x) => x !== p.id))}
            />
            <span>
              {p.product_code} · {p.product_name}
            </span>
          </label>
        ))}
      </div>
    </div>
  )
}

function VisitOutputDialog({ meta, visit, onClose, onSaved }: { meta: CrmMeta; visit: Row; onClose: () => void; onSaved: () => void }) {
  const o = visit.output ?? {}
  const [form, setForm] = useState({
    person_met: o.person_met ?? visit.contact_person ?? '',
    discussion_summary: o.discussion_summary ?? '',
    customer_requirement: o.customer_requirement ?? '',
    estimated_value: o.estimated_value ? String(o.estimated_value) : visit.expected_value ? String(visit.expected_value) : '',
    expected_closing_date: o.expected_closing_date ?? '',
    outcome: o.outcome ?? '',
    next_action: o.next_action ?? '',
  })
  const discussed: string[] = (visit.products ?? []).filter((p: Row) => p.kind === 'discussed' && p.product).map((p: Row) => p.product.id)
  const [productIds, setProductIds] = useState<string[]>(discussed)
  const [actions, setActions] = useState<ActionDraft[]>([])
  const [forecast, setForecast] = useState(false)
  const [confidence, setConfidence] = useState('medium')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }))
  const canForecast = ['opportunity', 'quotation_required'].includes(form.outcome) && Number(form.estimated_value) > 0 && Boolean(form.expected_closing_date)

  async function save() {
    setBusy(true)
    setErr('')
    try {
      await send('POST', '/api/crm/visit-outputs', {
        visit_id: visit.id,
        ...form,
        estimated_value: Number(form.estimated_value) || 0,
        product_ids: productIds,
        actions: actions.filter((a) => a.description.trim()),
        add_to_forecast: forecast && canForecast ? { confidence } : null,
      })
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={`Visit output · ${visit.party}`} description={`Planned for ${fmtDate(visit.planned_date)}. Saving marks the visit as completed.`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Person met">
          <input className={inputCls} value={form.person_met} onChange={(e) => set('person_met', e.target.value)} />
        </Field>
        <Field label="Outcome">
          <select className={inputCls} value={form.outcome} onChange={(e) => set('outcome', e.target.value)}>
            <option value="">Select outcome</option>
            {OUTCOMES.map((x) => (
              <option key={x.value} value={x.value}>
                {x.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Discussion summary" className="sm:col-span-2">
          <textarea className={textareaCls} value={form.discussion_summary} onChange={(e) => set('discussion_summary', e.target.value)} />
        </Field>
        <Field label="Customer requirement" className="sm:col-span-2">
          <textarea className={textareaCls} value={form.customer_requirement} onChange={(e) => set('customer_requirement', e.target.value)} />
        </Field>
        <ProductPicker className="sm:col-span-2" label="Products discussed" meta={meta} value={productIds} onChange={setProductIds} />
        <Field label="Estimated value (INR)">
          <input type="number" min={0} className={inputCls} value={form.estimated_value} onChange={(e) => set('estimated_value', e.target.value)} />
        </Field>
        <Field label="Expected closing date">
          <input type="date" className={inputCls} value={form.expected_closing_date} onChange={(e) => set('expected_closing_date', e.target.value)} />
        </Field>
        <Field label="Next action" className="sm:col-span-2">
          <input className={inputCls} value={form.next_action} onChange={(e) => set('next_action', e.target.value)} />
        </Field>
      </div>

      <ActionEditor meta={meta} actions={actions} onChange={setActions} />

      <div className="flex flex-col gap-2 rounded-md border p-3 text-sm">
        <label className={`flex items-center gap-2 ${canForecast ? '' : 'opacity-60'}`}>
          <input type="checkbox" checked={forecast && canForecast} disabled={!canForecast} onChange={(e) => setForecast(e.target.checked)} />
          Add this opportunity to the sales forecast
        </label>
        {!canForecast ? (
          <p className="text-xs text-muted-foreground">Available when the outcome is Opportunity or Quotation required, with an estimated value and closing date.</p>
        ) : null}
        {forecast && canForecast ? (
          <Field label="Confidence">
            <select className={inputCls} value={confidence} onChange={(e) => setConfidence(e.target.value)}>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </Field>
        ) : null}
      </div>

      {form.outcome === 'quotation_required' ? (
        <Link href={`/dashboard/sales-quotation/new?crmVisit=${visit.id}`} className="text-sm font-medium underline">
          Create quotation for this visit (opens the quotation form with customer and products prefilled)
        </Link>
      ) : null}

      {err ? <ErrorNote>{err}</ErrorNote> : null}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
        <Button onClick={save} disabled={busy}>
          {busy ? 'Saving…' : 'Save output'}
        </Button>
      </div>
    </Modal>
  )
}

export function ActionEditor({ meta, actions, onChange }: { meta: CrmMeta; actions: ActionDraft[]; onChange: (a: ActionDraft[]) => void }) {
  const update = (i: number, patch: Partial<ActionDraft>) => onChange(actions.map((a, idx) => (idx === i ? { ...a, ...patch } : a)))
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">Action points</span>
        <Button size="xs" variant="outline" onClick={() => onChange([...actions, { description: '', owner_id: meta.me.id, due_date: '', priority: 'medium' }])}>
          Add action
        </Button>
      </div>
      {actions.map((a, i) => (
        <div key={i} className="grid gap-2 rounded-md border p-2 sm:grid-cols-[1fr_10rem_9rem_7rem_auto]">
          <input aria-label="Action description" className={inputCls} placeholder="What needs to be done" value={a.description} onChange={(e) => update(i, { description: e.target.value })} />
          <select aria-label="Owner" className={inputCls} value={a.owner_id} onChange={(e) => update(i, { owner_id: e.target.value })}>
            {meta.users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
          <input aria-label="Due date" type="date" className={inputCls} value={a.due_date} onChange={(e) => update(i, { due_date: e.target.value })} />
          <select aria-label="Priority" className={inputCls} value={a.priority} onChange={(e) => update(i, { priority: e.target.value })}>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
          <Button size="xs" variant="outline" onClick={() => onChange(actions.filter((_, idx) => idx !== i))}>
            Remove
          </Button>
        </div>
      ))}
    </div>
  )
}

function RescheduleDialog({ visit, onClose, onSaved }: { visit: Row; onClose: () => void; onSaved: () => void }) {
  const [date, setDate] = useState(visit.planned_date)
  const [err, setErr] = useState('')
  async function save() {
    try {
      await send('PATCH', '/api/crm/visits', { id: visit.id, action: 'reschedule', planned_date: date })
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
    }
  }
  return (
    <Modal open onClose={onClose} title={`Reschedule · ${visit.party}`}>
      <Field label="New visit date">
        <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      {err ? <ErrorNote>{err}</ErrorNote> : null}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
        <Button onClick={save}>Reschedule</Button>
      </div>
    </Modal>
  )
}

function VisitDetail({ visit, onClose }: { visit: Row; onClose: () => void }) {
  const o = visit.output
  const interest = (visit.products ?? []).filter((p: Row) => p.kind === 'interest' && p.product)
  const discussed = (visit.products ?? []).filter((p: Row) => p.kind === 'discussed' && p.product)
  const line = (k: string, v: unknown) => (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{k}</dt>
      <dd>{v === null || v === undefined || v === '' ? '—' : String(v)}</dd>
    </div>
  )
  return (
    <Modal open onClose={onClose} title={`Visit · ${visit.party}`} description={`${fmtDate(visit.planned_date)} · ${visit.manager_name}`}>
      <div className="flex items-center gap-2">
        <StatusPill value={visit.status} />
        {visit.rescheduled_from ? <span className="text-xs text-muted-foreground">Rescheduled from {fmtDate(visit.rescheduled_from)}</span> : null}
      </div>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        {line('Contact person', visit.contact_person)}
        {line('Location', visit.location)}
        {line('Region', visit.region)}
        {line('Purpose', visit.purpose)}
        {line('Expected value', inr(visit.expected_value))}
        {line('Products of interest', interest.map((p: Row) => p.product.product_name).join(', '))}
        {line('Remarks', visit.remarks)}
      </dl>
      {o ? (
        <>
          <h3 className="text-sm font-semibold">Visit output</h3>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            {line('Outcome', label(o.outcome))}
            {line('Person met', o.person_met)}
            {line('Summary', o.discussion_summary)}
            {line('Requirement', o.customer_requirement)}
            {line('Products discussed', discussed.map((p: Row) => p.product.product_name).join(', '))}
            {line('Estimated value', inr(o.estimated_value))}
            {line('Expected closing', fmtDate(o.expected_closing_date))}
            {line('Next action', o.next_action)}
          </dl>
        </>
      ) : (
        <Empty>No output recorded yet.</Empty>
      )}
      {visit.status !== 'cancelled' ? (
        <Link href={`/dashboard/sales-quotation/new?crmVisit=${visit.id}`} className="text-sm font-medium underline">
          Create quotation from this visit
        </Link>
      ) : null}
    </Modal>
  )
}
