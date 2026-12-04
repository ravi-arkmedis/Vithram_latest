'use client'

import React, { useEffect, useMemo, useState } from 'react'
import useSWR from 'swr'
import { AlertCircle, CheckCircle2, Lock } from 'lucide-react'
import { formatQuantity } from '@/lib/inventory/stock-rules'
import {
  TESTS_OPTIONS,
  rmtDecimals,
  type RodEntry,
  type SendingResponse,
  type TestsOption,
} from '@/lib/qc/raw-material-testing'

const fetcher = async (url: string) => {
  const res = await fetch(url)
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error || 'Request failed')
  return json
}

function formatDate(d: string | null) {
  if (!d) return '—'
  const dt = new Date(`${d.slice(0, 10)}T00:00:00`)
  return Number.isNaN(dt.getTime()) ? d : dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

function formatRecordedAt(iso: string | null) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
}

function Notice({ tone, children }: { tone: 'amber' | 'red' | 'green'; children: React.ReactNode }) {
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

export default function RawMaterialSampleSending({
  lineId,
  uom,
  rods,
  rodsDirty,
  canEdit,
  onChanged,
}: {
  lineId: string
  uom: string | null
  rods: RodEntry[]
  rodsDirty: boolean
  canEdit: boolean
  onChanged: () => void
}) {
  const key = `/api/qc/raw-material-testing/${lineId}/sending`
  const swr = useSWR<SendingResponse>(key, fetcher)
  const data = swr.data
  const sent = data?.sending?.status === 'Sent'
  const decimals = rmtDecimals(uom)

  const [tests, setTests] = useState<Record<string, TestsOption | ''>>({})
  const [lab, setLab] = useState('')
  const [date, setDate] = useState('')
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState<'save' | 'record' | null>(null)
  const [labFocused, setLabFocused] = useState(false)
  const [message, setMessage] = useState<{ tone: 'red' | 'green'; text: string } | null>(null)

  // Fill the form from what is saved. The date defaults to today only when nothing has been saved yet.
  useEffect(() => {
    if (!data || dirty) return
    setTests(Object.fromEntries(rods.map(r => [r.id, data.tests[r.id] ?? ''])))
    setLab(data.sending?.testing_lab ?? '')
    setDate(data.sending?.sample_sent_date ?? data.today)
  }, [data, rods, dirty])

  const suggestions = useMemo(() => {
    const typed = lab.trim().toLowerCase()
    if (!data || !typed) return []
    return data.labs.filter(name => name.toLowerCase().includes(typed) && name.toLowerCase() !== typed).slice(0, 8)
  }, [data, lab])

  if (swr.isLoading) {
    return <div className="bg-white border border-gray-200 rounded-lg p-4 text-xs text-gray-500">Loading sample sending…</div>
  }
  if (swr.error || !data) {
    return (
      <div className="bg-white border border-gray-200 rounded-lg p-4">
        <h2 className="text-sm font-medium text-gray-900 mb-2">Sample Sending</h2>
        <Notice tone="red">{(swr.error as Error | undefined)?.message ?? 'Unable to load sample sending.'}</Notice>
      </div>
    )
  }

  const fmt = (n: number | null) => (n === null ? '—' : formatQuantity(n, decimals))
  const allIdentified = rods.length > 0 && rods.every(r => r.complete)
  const editable = canEdit && data.can_edit && !sent

  function touch() {
    setDirty(true)
    setMessage(null)
  }

  function problems(forRecord: boolean): string | null {
    if (rodsDirty) return 'Save the rod details above before saving or recording sample sending.'
    if (forRecord) {
      if (rods.length === 0) return 'Identify at least one rod (Heat Number and Material Qty) first.'
      const incomplete = rods.findIndex(r => !r.complete)
      if (incomplete >= 0) return `Rod ${incomplete + 1}: Heat Number and Material Qty must be recorded first.`
      const missing = rods.findIndex(r => !tests[r.id])
      if (missing >= 0) return `Rod ${missing + 1} (${rods[missing].heat_no}): select Tests Requested (UT, Chemical or Both).`
      if (!lab.trim()) return 'Enter the Testing Lab.'
      if (!date) return 'Select the Sample Sent Date.'
    }
    if (date && data) {
      if (date > data.today) return 'Sample Sent Date cannot be in the future.'
      if (data.receipt_date && date < data.receipt_date) {
        return `Sample Sent Date cannot be before the GRN Receipt Date (${formatDate(data.receipt_date)}).`
      }
    }
    return null
  }

  async function submit(record: boolean) {
    const problem = problems(record)
    if (problem) {
      setMessage({ tone: 'red', text: problem })
      return
    }
    if (
      record &&
      !window.confirm(
        `Record sample sending for ${rods.length} rod${rods.length === 1 ? '' : 's'} to ${lab.trim()}? After this, the sent details can only be changed through Correct Entry.`,
      )
    ) {
      return
    }
    setBusy(record ? 'record' : 'save')
    setMessage(null)
    try {
      const res = await fetch(key, {
        method: record ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tests: rods.map(r => ({ entry_id: r.id, tests_requested: tests[r.id] ?? '' })),
          testing_lab: lab.trim(),
          sample_sent_date: date || null,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setMessage({ tone: 'red', text: json.error || 'Unable to save sample sending.' })
        return
      }
      setDirty(false)
      setMessage({
        tone: 'green',
        text: record
          ? json.result?.already_recorded
            ? 'Sample sending was already recorded. Nothing new was created.'
            : 'Sample sending recorded.'
          : 'Progress saved. Samples are not marked as sent yet.',
      })
      await swr.mutate()
      onChanged()
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="bg-white border border-gray-200 rounded-lg">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-100">
        <h2 className="text-sm font-medium text-gray-900">Sample Sending</h2>
        {sent ? (
          <span className="inline-flex items-center gap-1 text-xs text-green-700">
            <Lock size={11} /> Sent — read-only
          </span>
        ) : (
          <span className="text-xs text-gray-500">{data.sending ? 'Progress saved, not sent' : 'Not sent'}</span>
        )}
      </div>

      <div className="px-4 py-3 space-y-3">
        {!data.can_edit && !sent && <Notice tone="amber">You can view these details but do not have permission to change them.</Notice>}
        {!allIdentified && !sent && (
          <Notice tone="amber">Every rod needs a Heat Number and Material Qty (saved above) before sample sending can be recorded.</Notice>
        )}
        <p className="text-xs text-gray-500">
          Samples are sent together, but each rod keeps its own Heat Number, quantity, reports and Quality decision. Recording sending does
          not approve any rod, receive stock, reserve stock or deduct the laboratory sample from Material Qty.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-gray-500 border-b border-gray-100">
                <th className="py-2 pr-2 font-medium w-12">Rod</th>
                <th className="px-2 py-2 font-medium">Heat Number</th>
                <th className="px-2 py-2 font-medium w-36">Material Qty</th>
                <th className="px-2 py-2 font-medium w-20">UOM</th>
                <th className="px-2 py-2 font-medium w-44">Tests Requested</th>
              </tr>
            </thead>
            <tbody>
              {rods.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-3 text-gray-500">No rods have been saved for this receipt line yet.</td>
                </tr>
              )}
              {rods.map((r, i) => (
                <tr key={r.id} className="border-b border-gray-50 last:border-b-0">
                  <td className="py-2 pr-2 text-gray-500">{i + 1}</td>
                  <td className="px-2 py-2 text-gray-800">{r.heat_no ?? <span className="text-amber-700">Missing</span>}</td>
                  <td className="px-2 py-2 text-gray-800">{fmt(r.material_qty)}</td>
                  <td className="px-2 py-2 text-gray-600">{r.uom ?? uom ?? '—'}</td>
                  <td className="px-2 py-2">
                    {editable ? (
                      <select
                        value={tests[r.id] ?? ''}
                        onChange={e => {
                          touch()
                          setTests(prev => ({ ...prev, [r.id]: e.target.value as TestsOption | '' }))
                        }}
                        aria-label={`Rod ${i + 1} Tests Requested`}
                        className="w-full border border-gray-200 rounded px-2 py-1.5 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400"
                      >
                        <option value="">Select…</option>
                        {TESTS_OPTIONS.map(o => (
                          <option key={o} value={o}>{o}</option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-gray-800">{data.tests[r.id] ?? '—'}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="relative">
            <label htmlFor="rmt-testing-lab" className="block text-[11px] text-gray-500 mb-1">Testing Lab</label>
            {editable ? (
              <>
                <input
                  id="rmt-testing-lab"
                  value={lab}
                  autoComplete="off"
                  maxLength={200}
                  onChange={e => {
                    touch()
                    setLab(e.target.value)
                  }}
                  onFocus={() => setLabFocused(true)}
                  onBlur={() => setLabFocused(false)}
                  className="w-full border border-gray-200 rounded px-2 py-1.5 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400"
                />
                {labFocused && suggestions.length > 0 && (
                  <ul
                    role="listbox"
                    aria-label="Saved laboratory names"
                    className="absolute z-10 left-0 right-0 mt-1 bg-white border border-gray-200 rounded shadow-sm max-h-44 overflow-y-auto"
                  >
                    {suggestions.map(name => (
                      <li key={name} role="option" aria-selected={false}>
                        <button
                          type="button"
                          onMouseDown={e => e.preventDefault()}
                          onClick={() => {
                            touch()
                            setLab(name)
                            setLabFocused(false)
                          }}
                          className="w-full text-left px-2.5 py-1.5 text-xs text-gray-800 hover:bg-blue-50"
                        >
                          {name}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <p className="text-xs text-gray-800 py-1.5">{data.sending?.testing_lab ?? '—'}</p>
            )}
          </div>

          <div>
            <label htmlFor="rmt-sample-sent-date" className="block text-[11px] text-gray-500 mb-1">Sample Sent Date</label>
            {editable ? (
              <input
                id="rmt-sample-sent-date"
                type="date"
                value={date}
                min={data.receipt_date ?? undefined}
                max={data.today}
                onChange={e => {
                  touch()
                  setDate(e.target.value)
                }}
                className="w-full border border-gray-200 rounded px-2 py-1.5 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400"
              />
            ) : (
              <p className="text-xs text-gray-800 py-1.5">{formatDate(data.sending?.sample_sent_date ?? null)}</p>
            )}
            {editable && data.receipt_date && (
              <p className="text-[11px] text-gray-400 mt-1">Between GRN Receipt Date ({formatDate(data.receipt_date)}) and today.</p>
            )}
          </div>
        </div>

        {sent && (
          <div className="flex flex-wrap gap-x-8 gap-y-2 text-xs border-t border-gray-100 pt-3">
            <div>
              <p className="text-[11px] text-gray-400">Recorded At</p>
              <p className="text-gray-800">{formatRecordedAt(data.sending?.sent_at ?? null)}</p>
            </div>
            <div>
              <p className="text-[11px] text-gray-400">Recorded By</p>
              <p className="text-gray-800">{data.sending?.sent_by_name ?? '—'}</p>
            </div>
          </div>
        )}

        {message && <Notice tone={message.tone}>{message.text}</Notice>}

        {editable && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-gray-100 pt-3">
            <button
              type="button"
              onClick={() => submit(false)}
              disabled={busy !== null || !dirty || rods.length === 0}
              className="px-3 py-1.5 rounded border border-gray-300 text-gray-700 text-xs font-medium hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {busy === 'save' ? 'Saving…' : 'Save Progress'}
            </button>
            <button
              type="button"
              onClick={() => submit(true)}
              disabled={busy !== null || rods.length === 0}
              className="px-3 py-1.5 rounded bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {busy === 'record' ? 'Recording…' : 'Record Sample Sending'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
