'use client'

import React, { useEffect, useMemo, useState } from 'react'
import useSWR from 'swr'
import { AlertCircle, CheckCircle2, Lock, Plus, Search, Trash2 } from 'lucide-react'
import { formatQuantity } from '@/lib/inventory/stock-rules'
import {
  PROGRESS_FILTERS,
  isHeatBlank,
  isQtyBlank,
  matchesProgressFilter,
  rmtDecimals,
  validateRods,
  type HistoryEvent,
  type ProgressFilter,
  type RodEntry,
  type SendingResponse,
  type TestingLineSummary,
} from '@/lib/qc/raw-material-testing'
import RawMaterialSampleSending from '@/components/screens/Phase2/RawMaterialSampleSending'
import RawMaterialReports from '@/components/screens/Phase2/RawMaterialReports'
import RawMaterialQualityDecision from '@/components/screens/Phase2/RawMaterialQualityDecision'

interface ListResponse {
  lines: TestingLineSummary[]
  can_edit: boolean
  setup_required?: boolean
  setup_hint?: string
  error?: string
}

interface DetailResponse {
  line: {
    line_id: string
    grn_number: string | null
    receipt_date: string | null
    supplier_name: string | null
    item_code: string | null
    item_name: string | null
    uom: string | null
    received_qty: number
    heat_no_on_receipt: string | null
  }
  rods: RodEntry[]
  history?: HistoryEvent[]
  history_error?: string | null
  recorded_qty: number
  unrecorded_qty: number
  ready_for_sending: boolean
  line_level_locked: boolean
  can_edit: boolean
  error?: string
}

interface FormRow {
  key: string
  id: string | null
  heat_no: string
  material_qty: string
  locked: boolean
  lock_reason: string | null
}

const fetcher = async (url: string) => {
  const res = await fetch(url)
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error || 'Request failed')
  return json
}

let rowCounter = 0
const blankRow = (): FormRow => ({ key: `new-${++rowCounter}`, id: null, heat_no: '', material_qty: '', locked: false, lock_reason: null })

function rowsFromRods(rods: RodEntry[]): FormRow[] {
  if (rods.length === 0) return [blankRow()]
  return rods.map(r => ({
    key: r.id,
    id: r.id,
    heat_no: r.heat_no ?? '',
    material_qty: r.material_qty === null ? '' : String(r.material_qty),
    locked: r.locked,
    lock_reason: r.lock_reason,
  }))
}

function formatDate(d: string | null) {
  if (!d) return '—'
  const dt = new Date(d)
  return Number.isNaN(dt.getTime()) ? d : dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

function progressSummary(l: TestingLineSummary): string {
  const s = l.heat_summary
  if (!s || s.total === 0) return l.rod_count > 0 ? `${l.rod_count} heat${l.rod_count === 1 ? '' : 's'} identified` : 'No heats identified'
  const parts = [
    s.not_sent > 0 && `${s.not_sent} not sent`,
    s.reports_open > 0 && `${s.reports_open} reports open`,
    s.awaiting_decision > 0 && `${s.awaiting_decision} awaiting decision`,
    s.approved > 0 && `${s.approved} approved`,
    s.rejected > 0 && `${s.rejected} rejected`,
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : `${s.total} heat${s.total === 1 ? '' : 's'}`
}

const isSavedRecord = (l: TestingLineSummary) => l.rod_count > 0 || (l.heat_summary?.total ?? 0) > 0

export default function RawMaterialTestingScreen() {
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [progressFilter, setProgressFilter] = useState<ProgressFilter>('all')
  const [pickerOpen, setPickerOpen] = useState(false)

  const list = useSWR<ListResponse>('/api/qc/raw-material-testing', fetcher)
  const lines = list.data?.lines ?? []
  const loadFailed = Boolean(list.error)

  const savedLines = useMemo(() => lines.filter(isSavedRecord), [lines])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return savedLines.filter(l => {
      if (!matchesProgressFilter(l.heat_summary, progressFilter)) return false
      if (!q) return true
      return [l.grn_number, l.item_code, l.item_name, l.supplier_name, ...(l.heat_numbers ?? [])].some(v => String(v ?? '').toLowerCase().includes(q))
    })
  }, [savedLines, search, progressFilter])

  if (selectedId) {
    return (
      <div className="p-4 md:p-6 space-y-4">
        <button
          type="button"
          onClick={() => setSelectedId(null)}
          className="text-xs font-medium text-blue-600 hover:underline"
        >
          ← Back to Raw Material Testing list
        </button>
        <LineDetail key={selectedId} lineId={selectedId} onSaved={() => list.mutate()} />
      </div>
    )
  }

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">Raw Material Testing</h1>
          <p className="text-xs text-gray-500 mt-0.5">
            One row per received Raw Material line. Opening a record does not send samples, approve, reject or receive any stock.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          disabled={list.isLoading || loadFailed || Boolean(list.data?.setup_required)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 flex-shrink-0"
        >
          <Plus size={13} /> New Testing
        </button>
      </div>

      {list.data?.setup_required && <Banner tone="amber">{list.data.setup_hint}</Banner>}
      {loadFailed && (
        <Banner tone="red">
          Raw Material Testing records could not be loaded: {(list.error as Error).message}. This is not an empty list.
        </Banner>
      )}

      <div className="bg-white border border-gray-200 rounded-lg">
        <div className="p-2.5 border-b border-gray-100 flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search GRN, Item, Supplier or Heat No."
              aria-label="Search saved records"
              className="w-full border border-gray-200 rounded pl-7 pr-2.5 py-1.5 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400"
            />
          </div>
          <select
            value={progressFilter}
            onChange={e => setProgressFilter(e.target.value as ProgressFilter)}
            aria-label="Filter by progress"
            className="border border-gray-200 rounded px-2 py-1.5 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400"
          >
            {PROGRESS_FILTERS.map(f => (
              <option key={f.value} value={f.value}>{f.label}</option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-gray-500 border-b border-gray-100">
                <th className="px-3 py-2 font-medium whitespace-nowrap">GRN Number</th>
                <th className="px-3 py-2 font-medium whitespace-nowrap">Receipt Date</th>
                <th className="px-3 py-2 font-medium">Supplier</th>
                <th className="px-3 py-2 font-medium">Item Code / Name</th>
                <th className="px-3 py-2 font-medium">Heat-wise Progress</th>
                <th className="px-3 py-2 font-medium text-right">Open</th>
              </tr>
            </thead>
            <tbody>
              {list.isLoading && (
                <tr><td colSpan={6} className="px-3 py-4 text-gray-500">Loading records…</td></tr>
              )}
              {!list.isLoading && !loadFailed && !list.data?.setup_required && filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-4 text-gray-500">
                    {savedLines.length === 0
                      ? 'No Raw Material Testing records have been saved yet. Use New Testing to start one.'
                      : 'No saved record matches your search and filter.'}
                  </td>
                </tr>
              )}
              {!loadFailed && filtered.map(l => (
                <tr key={l.line_id} className="border-b border-gray-50 last:border-b-0 hover:bg-blue-50/50">
                  <td className="px-3 py-2 font-medium text-blue-600 whitespace-nowrap">{l.grn_number ?? 'GRN'}</td>
                  <td className="px-3 py-2 text-gray-600 whitespace-nowrap">{formatDate(l.receipt_date)}</td>
                  <td className="px-3 py-2 text-gray-700">{l.supplier_name ?? '—'}</td>
                  <td className="px-3 py-2 text-gray-800">
                    {l.item_code} <span className="text-gray-500">— {l.item_name}</span>
                  </td>
                  <td className="px-3 py-2 text-gray-600">{progressSummary(l)}</td>
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => setSelectedId(l.line_id)}
                      className="px-2.5 py-1 rounded border border-gray-300 text-gray-700 text-xs font-medium hover:bg-gray-50"
                    >
                      Open
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {pickerOpen && (
        <NewTestingPicker
          lines={lines}
          onClose={() => setPickerOpen(false)}
          onSelect={id => {
            setPickerOpen(false)
            setSelectedId(id)
          }}
        />
      )}
    </div>
  )
}

function NewTestingPicker({
  lines,
  onClose,
  onSelect,
}: {
  lines: TestingLineSummary[]
  onClose: () => void
  onSelect: (lineId: string) => void
}) {
  const [q, setQ] = useState('')
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (!needle) return lines
    return lines.filter(l => [l.grn_number, l.item_code, l.item_name, l.supplier_name].some(v => String(v ?? '').toLowerCase().includes(needle)))
  }, [lines, q])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="New Testing">
      <div className="bg-white rounded-lg shadow-lg w-full max-w-xl max-h-[80vh] flex flex-col">
        <div className="px-4 py-3 border-b border-gray-100">
          <h2 className="text-sm font-semibold text-gray-900">New Testing — select the received material line</h2>
          <p className="text-[11px] text-gray-500 mt-0.5">
            A line that already has a testing record opens that record; no second record is created.
          </p>
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Search GRN, Item or Supplier"
            aria-label="Search receipt lines"
            className="mt-2 w-full border border-gray-200 rounded px-2.5 py-1.5 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400"
          />
        </div>
        <div className="overflow-y-auto flex-1">
          {shown.length === 0 && (
            <p className="p-4 text-xs text-gray-500">
              {lines.length === 0 ? 'No received Raw Material lines need Quality Control.' : 'No receipt line matches your search.'}
            </p>
          )}
          {shown.map(l => {
            const decimals = rmtDecimals(l.uom)
            return (
              <button
                key={l.line_id}
                type="button"
                onClick={() => onSelect(l.line_id)}
                className="w-full text-left px-4 py-2.5 border-b border-gray-100 last:border-b-0 hover:bg-blue-50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-blue-600">{l.grn_number ?? 'GRN'}</span>
                  <span className="text-[11px] text-gray-400">{formatDate(l.receipt_date)}</span>
                </div>
                <div className="text-xs text-gray-800 mt-0.5">
                  {l.item_code} <span className="text-gray-500">— {l.item_name}</span>
                </div>
                <div className="text-[11px] text-gray-500 mt-0.5">
                  {l.supplier_name ?? '—'} · Received {formatQuantity(l.received_qty, decimals)} {l.uom ?? ''} ·{' '}
                  {isSavedRecord(l) ? 'Existing record — opens it' : 'No testing record yet'}
                </div>
              </button>
            )
          })}
        </div>
        <div className="px-4 py-3 border-t border-gray-100 flex justify-end">
          <button type="button" onClick={onClose} className="px-3 py-1.5 rounded border border-gray-300 text-gray-700 text-xs font-medium hover:bg-gray-50">
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}

function Banner({ tone, children }: { tone: 'amber' | 'red' | 'green'; children: React.ReactNode }) {
  const styles = {
    amber: 'bg-amber-50 border-amber-200 text-amber-800',
    red: 'bg-red-50 border-red-200 text-red-700',
    green: 'bg-green-50 border-green-200 text-green-700',
  }[tone]
  return (
    <div role={tone === 'red' ? 'alert' : 'status'} className={`flex items-start gap-2 border rounded px-3 py-2 text-xs ${styles}`}>
      {tone === 'green' ? <CheckCircle2 size={14} className="mt-0.5 flex-shrink-0" /> : <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />}
      <span>{children}</span>
    </div>
  )
}

function LineDetail({ lineId, onSaved }: { lineId: string; onSaved: () => void }) {
  const detail = useSWR<DetailResponse>(`/api/qc/raw-material-testing/${lineId}`, fetcher)
  // Same key as the Sample Sending section, so both share one request. Once sending is recorded the rods are read-only.
  const sendingState = useSWR<SendingResponse>(`/api/qc/raw-material-testing/${lineId}/sending`, fetcher)
  const sent = sendingState.data?.sending?.status === 'Sent'
  const [rows, setRows] = useState<FormRow[]>([])
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ tone: 'red' | 'green'; text: string } | null>(null)

  const data = detail.data

  useEffect(() => {
    if (data && !dirty) setRows(rowsFromRods(data.rods))
  }, [data, dirty])

  if (detail.isLoading) return <div className="bg-white border border-gray-200 rounded-lg p-6 text-xs text-gray-500">Loading…</div>
  if (detail.error || !data) {
    return <Banner tone="red">{(detail.error as Error | undefined)?.message ?? 'Unable to load this receipt line.'}</Banner>
  }

  const { line } = data
  const decimals = rmtDecimals(line.uom)
  const canEdit = data.can_edit && !data.line_level_locked && !sent
  const fmt = (n: number) => formatQuantity(n, decimals)

  const editedTotal = rows.reduce((s, r) => s + (isQtyBlank(r.material_qty) || !Number.isFinite(Number(r.material_qty)) ? 0 : Number(r.material_qty)), 0)
  const roundedTotal = Math.round(editedTotal * 1000) / 1000
  const overBy = Math.round((roundedTotal - line.received_qty) * 1000) / 1000
  const duplicateHeats = new Set(
    Object.entries(
      rows.reduce<Record<string, number>>((acc, r) => {
        const k = r.heat_no.trim().toLowerCase()
        if (k) acc[k] = (acc[k] ?? 0) + 1
        return acc
      }, {}),
    )
      .filter(([, n]) => n > 1)
      .map(([k]) => k),
  )

  function update(key: string, patch: Partial<FormRow>) {
    setDirty(true)
    setMessage(null)
    setRows(prev => prev.map(r => (r.key === key ? { ...r, ...patch } : r)))
  }

  async function removeRow(row: FormRow) {
    if (!row.id) {
      setDirty(true)
      setRows(prev => (prev.length > 1 ? prev.filter(r => r.key !== row.key) : [blankRow()]))
      return
    }
    if (!window.confirm(`Remove rod ${row.heat_no || ''}? This cannot be undone.`)) return
    setMessage(null)
    const res = await fetch(`/api/qc/raw-material-testing/${lineId}?entry=${row.id}`, { method: 'DELETE' })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) {
      setMessage({ tone: 'red', text: json.error || 'Unable to remove the rod.' })
      return
    }
    setDirty(false)
    await detail.mutate()
    onSaved()
  }

  async function save() {
    const payloadRows = rows.filter(r => !(r.id === null && isHeatBlank(r.heat_no) && isQtyBlank(r.material_qty)))
    if (payloadRows.length === 0) {
      setMessage({ tone: 'red', text: 'Add at least one rod before saving.' })
      return
    }
    const checked = validateRods(
      payloadRows.map(r => ({ id: r.id, heat_no: r.heat_no, material_qty: r.material_qty })),
      line.uom,
    )
    if (!checked.ok) {
      setMessage({ tone: 'red', text: checked.error })
      return
    }
    setSaving(true)
    setMessage(null)
    try {
      const res = await fetch(`/api/qc/raw-material-testing/${lineId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entries: checked.rods }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setMessage({ tone: 'red', text: json.error || 'Unable to save the rods.' })
        return
      }
      setDirty(false)
      setMessage({ tone: 'green', text: 'Rod details saved.' })
      await detail.mutate()
      onSaved()
    } finally {
      setSaving(false)
    }
  }

  const unrecorded = Math.round((line.received_qty - roundedTotal) * 1000) / 1000

  return (
    <div className="space-y-3">
      <div className="bg-white border border-gray-200 rounded-lg p-4">
        <h2 className="text-sm font-medium text-gray-900 mb-2">Receipt Details</h2>
        <div className="flex flex-wrap gap-x-8 gap-y-2 text-xs">
          <Fact label="GRN" value={line.grn_number ?? '—'} />
          <Fact label="Receipt Date" value={formatDate(line.receipt_date)} />
          <Fact label="Supplier" value={line.supplier_name ?? '—'} />
          <Fact label="Item" value={`${line.item_code ?? ''} — ${line.item_name ?? ''}`} />
          <Fact label="Received Qty" value={`${fmt(line.received_qty)} ${line.uom ?? ''}`} />
          <Fact label="UOM" value={line.uom ?? '—'} />
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-lg">
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-100">
          <h2 className="text-sm font-medium text-gray-900">Rod / Sample Details</h2>
          {canEdit && (
            <button
              type="button"
              onClick={() => { setDirty(true); setRows(prev => [...prev, blankRow()]) }}
              className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700"
            >
              <Plus size={12} /> Add Rod
            </button>
          )}
        </div>

        {!data.can_edit && (
          <div className="px-4 pt-3"><Banner tone="amber">You can view these details but do not have permission to change them.</Banner></div>
        )}
        {sent && (
          <div className="px-4 pt-3">
            <Banner tone="amber">Sample sending is recorded, so these rod details are read-only. Changes need the Correct Entry process.</Banner>
          </div>
        )}
        {data.line_level_locked && (
          <div className="px-4 pt-3">
            <Banner tone="amber">This line already has a line-level Quality decision or stock receipt, so rod entries can no longer be added.</Banner>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-gray-500 border-b border-gray-100">
                <th className="px-4 py-2 font-medium w-12">Rod</th>
                <th className="px-2 py-2 font-medium">Heat Number</th>
                <th className="px-2 py-2 font-medium w-44">Material Qty ({line.uom ?? 'UOM'})</th>
                <th className="px-2 py-2 font-medium w-24">UOM</th>
                <th className="px-2 py-2 font-medium w-36">Status</th>
                <th className="px-2 py-2 font-medium w-32">Sample Sending</th>
                <th className="px-2 py-2 font-medium min-w-44">Report Status</th>
                <th className="px-2 py-2 font-medium w-36">Quality Decision</th>
                <th className="px-2 py-2 w-10"><span className="sr-only">Remove</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const dup = duplicateHeats.has(r.heat_no.trim().toLowerCase()) && r.heat_no.trim() !== ''
                const complete = !isHeatBlank(r.heat_no) && !isQtyBlank(r.material_qty)
                const disabled = !canEdit || r.locked
                return (
                  <tr key={r.key} className="border-b border-gray-50 last:border-b-0">
                    <td className="px-4 py-2 text-gray-500">{i + 1}</td>
                    <td className="px-2 py-2">
                      <input
                        value={r.heat_no}
                        disabled={disabled}
                        onChange={e => update(r.key, { heat_no: e.target.value })}
                        aria-label={`Rod ${i + 1} Heat Number`}
                        aria-invalid={dup}
                        className={`w-full border rounded px-2 py-1.5 text-xs text-gray-800 bg-white disabled:bg-gray-50 disabled:text-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-400 ${dup ? 'border-red-400' : 'border-gray-200'}`}
                      />
                      {dup && <p className="text-[11px] text-red-600 mt-0.5">Repeated Heat Number</p>}
                    </td>
                    <td className="px-2 py-2">
                      <input
                        value={r.material_qty}
                        inputMode="decimal"
                        disabled={disabled}
                        onChange={e => update(r.key, { material_qty: e.target.value })}
                        aria-label={`Rod ${i + 1} Material Qty`}
                        className="w-full border border-gray-200 rounded px-2 py-1.5 text-xs text-gray-800 bg-white disabled:bg-gray-50 disabled:text-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-400"
                      />
                    </td>
                    <td className="px-2 py-2 text-gray-600">{line.uom ?? '—'}</td>
                    <td className="px-2 py-2">
                      {r.locked ? (
                        <span className="inline-flex items-center gap-1 text-gray-600"><Lock size={11} />{r.lock_reason}</span>
                      ) : complete ? (
                        <span className="text-green-700">Identified</span>
                      ) : (
                        <span className="text-amber-700">Incomplete</span>
                      )}
                    </td>
                    {(() => {
                      const p = r.id ? data.rods.find(x => x.id === r.id)?.progress : undefined
                      return (
                        <>
                          <td className="px-2 py-2 text-gray-800">
                            {!p ? '—' : p.sample_sending === 'Sent' ? (
                              <div>
                                <p className="text-green-700">Sent</p>
                                <p className="text-[11px] text-gray-500">{formatDate(p.sample_sent_date)}</p>
                              </div>
                            ) : (
                              <span className="text-gray-600">Not Sent</span>
                            )}
                          </td>
                          <td className={`px-2 py-2 ${p?.report_phase === 'complete' ? 'text-green-700' : p?.report_phase === 'partial' ? 'text-amber-700' : 'text-gray-800'}`}>
                            {p?.report_label ?? '—'}
                          </td>
                          <td className={`px-2 py-2 ${p?.decision === 'Approved for Use' ? 'text-green-700' : p?.decision === 'Rejected' ? 'text-red-700' : 'text-gray-800'}`}>
                            {p?.decision ?? '—'}
                          </td>
                        </>
                      )
                    })()}
                    <td className="px-2 py-2">
                      {canEdit && !r.locked && (
                        <button
                          type="button"
                          onClick={() => removeRow(r)}
                          aria-label={`Remove rod ${i + 1}`}
                          className="text-gray-400 hover:text-red-600"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <div className="px-4 py-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs space-y-0.5">
            <p className="text-gray-700">
              Recorded <span className="font-medium">{fmt(roundedTotal)}</span> of {fmt(line.received_qty)} {line.uom ?? ''} received
            </p>
            {overBy > 0 ? (
              <p className="text-red-600">Total rod quantity is {fmt(overBy)} above the Received Qty.</p>
            ) : unrecorded > 0 ? (
              <p className="text-gray-500">{fmt(unrecorded)} {line.uom ?? ''} is not yet assigned to any rod and will not be posted to stock.</p>
            ) : null}
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={save}
              disabled={saving || overBy > 0 || duplicateHeats.size > 0 || !dirty}
              className="px-3 py-1.5 rounded bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving ? 'Saving…' : 'Save Rods'}
            </button>
          )}
        </div>
        {message && <div className="px-4 pb-3"><Banner tone={message.tone}>{message.text}</Banner></div>}
      </div>

      <RawMaterialSampleSending
        lineId={lineId}
        uom={line.uom}
        rods={data.rods}
        rodsDirty={dirty}
        canEdit={data.can_edit}
        onChanged={() => {
          detail.mutate()
          onSaved()
        }}
      />

      <RawMaterialReports
        lineId={lineId}
        canEdit={data.can_edit}
        onChanged={() => {
          detail.mutate()
          onSaved()
        }}
      />

      <RawMaterialQualityDecision
        lineId={lineId}
        uom={line.uom}
        rods={data.rods}
        history={data.history ?? []}
        historyError={data.history_error ?? null}
        canEdit={data.can_edit}
        onChanged={() => {
          detail.mutate()
          onSaved()
        }}
      />
    </div>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] text-gray-400">{label}</p>
      <p className="text-gray-800">{value}</p>
    </div>
  )
}
