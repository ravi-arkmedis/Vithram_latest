'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { Button } from '@/components/ui/button'
import { fetcher, fmtDate, label, qs, send, type CrmMeta, type Row } from '@/lib/crm/client'
import { DataTable, ErrorNote, Field, inputCls, Modal, Panel, StatusPill, textareaCls } from './ui'

export function ActionsTab({ meta }: { meta: CrmMeta }) {
  const privileged = meta.me.level !== 'sales_manager'
  const [view, setView] = useState<'mine' | 'team'>('mine')
  const [status, setStatus] = useState('')
  const [source, setSource] = useState('')
  const [ownerId, setOwnerId] = useState('')
  const [dueFrom, setDueFrom] = useState('')
  const [dueTo, setDueTo] = useState('')
  const [completing, setCompleting] = useState<Row | null>(null)
  const [adding, setAdding] = useState(false)
  const [err, setErr] = useState('')

  const key = `/api/crm/actions${qs({ view, status, source, ownerId, dueFrom, dueTo })}`
  const { data, error, isLoading, mutate } = useSWR(key, fetcher)
  const actions: Row[] = data?.actions ?? []

  async function setStatusOf(a: Row, next: string) {
    setErr('')
    try {
      await send('PATCH', '/api/crm/actions', { id: a.id, status: next })
      mutate()
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  return (
    <Panel
      title="Action points"
      action={
        <Button size="sm" onClick={() => setAdding(true)}>
          Add action
        </Button>
      }
    >
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <div className="flex rounded-md border p-0.5 text-sm" role="group" aria-label="View">
          {(['mine', 'team'] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={`rounded px-3 py-1 ${view === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'}`}
            >
              {v === 'mine' ? 'My actions' : privileged ? 'All actions' : 'My team actions'}
            </button>
          ))}
        </div>
        <select aria-label="Status" className={`${inputCls} w-36`} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          <option value="pending">Pending</option>
          <option value="in_progress">In progress</option>
          <option value="completed">Completed</option>
          <option value="overdue">Overdue</option>
        </select>
        <select aria-label="Source" className={`${inputCls} w-40`} value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="">All sources</option>
          <option value="visit">Customer visit</option>
          <option value="discussion">Distributor discussion</option>
          <option value="review">Review</option>
        </select>
        {view === 'team' ? (
          <select aria-label="Owner" className={`${inputCls} w-40`} value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
            <option value="">All owners</option>
            {meta.users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        ) : null}
        <input aria-label="Due from" type="date" className={`${inputCls} w-36`} value={dueFrom} onChange={(e) => setDueFrom(e.target.value)} />
        <input aria-label="Due to" type="date" className={`${inputCls} w-36`} value={dueTo} onChange={(e) => setDueTo(e.target.value)} />
      </div>

      {err ? <ErrorNote>{err}</ErrorNote> : null}
      {error ? <ErrorNote>{error.message}</ErrorNote> : null}
      {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
      {data ? (
        <DataTable
          rows={actions}
          empty="No action points match these filters."
          columns={[
            { key: 'description', label: 'Action', render: (a) => <span className="block max-w-sm whitespace-normal">{a.description}</span> },
            { key: 'party_name', label: 'Customer / distributor' },
            { key: 'source', label: 'Source', render: (a) => label(a.source) },
            { key: 'owner_name', label: 'Owner' },
            { key: 'due_date', label: 'Due', render: (a) => <span className={a.overdue ? 'font-medium text-destructive' : ''}>{fmtDate(a.due_date)}</span> },
            { key: 'priority', label: 'Priority', kind: 'status' },
            { key: 'status', label: 'Status', render: (a) => (a.overdue ? <StatusPill value="overdue" /> : <StatusPill value={a.status} />) },
            {
              key: 'completion_remarks',
              label: 'Completion remarks',
              render: (a) => <span className="block max-w-xs whitespace-normal">{a.completion_remarks ?? '—'}</span>,
            },
            {
              key: 'ops',
              label: '',
              render: (a) =>
                a.status === 'completed' ? (
                  <Button size="xs" variant="outline" onClick={() => setStatusOf(a, 'pending')}>
                    Reopen
                  </Button>
                ) : (
                  <div className="flex gap-1">
                    {a.status === 'pending' ? (
                      <Button size="xs" variant="outline" onClick={() => setStatusOf(a, 'in_progress')}>
                        Start
                      </Button>
                    ) : null}
                    <Button size="xs" onClick={() => setCompleting(a)}>
                      Complete
                    </Button>
                  </div>
                ),
            },
          ]}
        />
      ) : null}

      {completing ? (
        <CompleteDialog
          action={completing}
          onClose={() => setCompleting(null)}
          onSaved={() => {
            setCompleting(null)
            mutate()
          }}
        />
      ) : null}
      {adding ? (
        <AddActionDialog
          meta={meta}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false)
            mutate()
          }}
        />
      ) : null}
    </Panel>
  )
}

function CompleteDialog({ action, onClose, onSaved }: { action: Row; onClose: () => void; onSaved: () => void }) {
  const [remarks, setRemarks] = useState('')
  const [err, setErr] = useState('')
  async function save() {
    try {
      await send('PATCH', '/api/crm/actions', { id: action.id, status: 'completed', completion_remarks: remarks })
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
    }
  }
  return (
    <Modal open onClose={onClose} title="Complete action point" description={action.description}>
      <Field label="Completion remarks">
        <textarea className={textareaCls} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
      </Field>
      {err ? <ErrorNote>{err}</ErrorNote> : null}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
        <Button onClick={save}>Mark completed</Button>
      </div>
    </Modal>
  )
}

function AddActionDialog({ meta, onClose, onSaved }: { meta: CrmMeta; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ description: '', party_name: '', owner_id: meta.me.id, due_date: '', priority: 'medium' })
  const [err, setErr] = useState('')
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }))
  async function save() {
    try {
      await send('POST', '/api/crm/actions', form)
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
    }
  }
  return (
    <Modal open onClose={onClose} title="Add action point">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Action" className="sm:col-span-2">
          <textarea className={textareaCls} value={form.description} onChange={(e) => set('description', e.target.value)} />
        </Field>
        <Field label="Customer / distributor (optional)">
          <input className={inputCls} value={form.party_name} onChange={(e) => set('party_name', e.target.value)} />
        </Field>
        <Field label="Owner">
          <select className={inputCls} value={form.owner_id} onChange={(e) => set('owner_id', e.target.value)}>
            {meta.users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Due date">
          <input type="date" className={inputCls} value={form.due_date} onChange={(e) => set('due_date', e.target.value)} />
        </Field>
        <Field label="Priority">
          <select className={inputCls} value={form.priority} onChange={(e) => set('priority', e.target.value)}>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
        </Field>
      </div>
      {err ? <ErrorNote>{err}</ErrorNote> : null}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
        <Button onClick={save}>Add action</Button>
      </div>
    </Modal>
  )
}
