'use client'

import React, { useEffect, useRef, useState } from 'react'
import useSWR from 'swr'
import { AlertCircle, CheckCircle2, Download, Eye, Pencil, Plus, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { PO_ATTACHMENT_MAX_BYTES, attachmentExtension, formatFileSize } from '@/lib/po-attachments'
import {
  RMT_REPORT_ACCEPT,
  RMT_REPORT_BUCKET,
  RMT_REPORT_TYPES,
  TESTS_OPTIONS,
  type ReportRow,
  type ReportsResponse,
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

export default function RawMaterialReports({
  lineId,
  canEdit,
  onChanged,
}: {
  lineId: string
  canEdit: boolean
  onChanged?: () => void
}) {
  const key = `/api/qc/raw-material-testing/${lineId}/reports`
  const swr = useSWR<ReportsResponse>(key, fetcher)
  const data = swr.data
  const [popup, setPopup] = useState<{ report: ReportRow | null } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  if (swr.isLoading) {
    return <div className="bg-white border border-gray-200 rounded-lg p-4 text-xs text-gray-500">Loading laboratory reports…</div>
  }
  if (swr.error || !data) {
    return (
      <div className="bg-white border border-gray-200 rounded-lg p-4">
        <h2 className="text-sm font-medium text-gray-900 mb-2">External Laboratory Reports</h2>
        <Notice tone="red">{(swr.error as Error | undefined)?.message ?? 'Unable to load laboratory reports.'}</Notice>
      </div>
    )
  }

  const canAdd = canEdit && data.can_edit && data.sent
  const base = `/api/qc/raw-material-testing/${lineId}/reports`

  return (
    <div className="bg-white border border-gray-200 rounded-lg">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-100">
        <h2 className="text-sm font-medium text-gray-900">External Laboratory Reports</h2>
        {canAdd && (
          <button
            type="button"
            onClick={() => {
              setNotice(null)
              setPopup({ report: null })
            }}
            className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700"
          >
            <Plus size={12} /> Add Report
          </button>
        )}
      </div>

      <div className="px-4 py-3 space-y-3">
        {!data.sent && <Notice tone="amber">Record Sample Sending first. Laboratory reports can be added once the samples have been sent.</Notice>}
        {notice && <Notice tone="green">{notice}</Notice>}

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-gray-500 border-b border-gray-100">
                <th className="py-2 pr-2 font-medium">Report Number</th>
                <th className="px-2 py-2 font-medium w-32">Report Date</th>
                <th className="px-2 py-2 font-medium">Linked Heats</th>
                <th className="px-2 py-2 font-medium w-56">File / Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.reports.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-3 text-gray-500">No laboratory reports have been added yet.</td>
                </tr>
              )}
              {data.reports.map(r => (
                <tr key={r.id} className="border-b border-gray-50 last:border-b-0 align-top">
                  <td className="py-2 pr-2">
                    <p className="text-gray-800">{r.report_number ?? <span className="text-amber-700">Missing</span>}</p>
                    {!r.complete && (
                      <p className="text-[11px] text-amber-700 mt-0.5">Incomplete — missing {r.missing.join(', ') || 'details'}</p>
                    )}
                  </td>
                  <td className="px-2 py-2 text-gray-800">{r.report_date ? formatDate(r.report_date) : <span className="text-amber-700">Missing</span>}</td>
                  <td className="px-2 py-2 text-gray-800">
                    {r.heats.map(h => (
                      <span key={h.entry_id} className="inline-block mr-2">
                        {h.heat_no ?? '—'} <span className="text-gray-500">({h.tests_covered ?? <span className="text-amber-700">tests?</span>})</span>
                      </span>
                    ))}
                  </td>
                  <td className="px-2 py-2">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      {r.has_file ? (
                        <>
                          <a
                            href={`${base}/${r.id}?mode=view`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700"
                            aria-label={`View ${r.file_name ?? 'report'}`}
                          >
                            <Eye size={12} /> View
                          </a>
                          <a
                            href={`${base}/${r.id}?mode=download`}
                            className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700"
                            aria-label={`Download ${r.file_name ?? 'report'}`}
                          >
                            <Download size={12} /> Download
                          </a>
                        </>
                      ) : (
                        <span className="text-amber-700">No file</span>
                      )}
                      {canAdd && !r.locked && (
                        <button
                          type="button"
                          onClick={() => {
                            setNotice(null)
                            setPopup({ report: r })
                          }}
                          className="inline-flex items-center gap-1 text-gray-600 hover:text-gray-900"
                        >
                          <Pencil size={12} /> Edit
                        </button>
                      )}
                      {r.locked && <span className="text-gray-500">Locked (decision recorded)</span>}
                    </div>
                    {r.file_name && (
                      <p className="text-[11px] text-gray-400 mt-0.5 break-all">
                        {r.file_name}
                        {r.file_size ? ` · ${formatFileSize(r.file_size)}` : ''}
                      </p>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {data.heats.length > 0 && data.sent && (
          <div className="border-t border-gray-100 pt-3">
            <h3 className="text-xs font-medium text-gray-700 mb-1">Report coverage per Heat</h3>
            <p className="text-[11px] text-gray-500 mb-2">
              Each Heat is checked on its own against its Tests Requested. Complete coverage does not mean the results are acceptable;
              Quality still makes the separate decision.
            </p>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-gray-500 border-b border-gray-100">
                  <th className="py-1.5 pr-2 font-medium">Heat Number</th>
                  <th className="px-2 py-1.5 font-medium w-28">Requested</th>
                  <th className="px-2 py-1.5 font-medium w-36">Covered</th>
                  <th className="px-2 py-1.5 font-medium w-40">Report status</th>
                </tr>
              </thead>
              <tbody>
                {data.heats.map(h => {
                  const covered = [h.ut_covered && 'UT', h.chemical_covered && 'Chemical'].filter(Boolean).join(' + ')
                  return (
                    <tr key={h.entry_id} className="border-b border-gray-50 last:border-b-0">
                      <td className="py-1.5 pr-2 text-gray-800">{h.heat_no ?? '—'}</td>
                      <td className="px-2 py-1.5 text-gray-800">{h.tests_requested ?? '—'}</td>
                      <td className="px-2 py-1.5 text-gray-800">{covered || 'None'}</td>
                      <td className="px-2 py-1.5">
                        {h.complete ? <span className="text-green-700">Reports complete</span> : <span className="text-amber-700">Reports incomplete</span>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {popup && data && (
        <ReportPopup
          lineId={lineId}
          data={data}
          report={popup.report}
          onClose={() => setPopup(null)}
          onSaved={async () => {
            setPopup(null)
            setNotice('Report saved.')
            await swr.mutate()
            onChanged?.()
          }}
        />
      )}
    </div>
  )
}

function ReportPopup({
  lineId,
  data,
  report,
  onClose,
  onSaved,
}: {
  lineId: string
  data: ReportsResponse
  report: ReportRow | null
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const base = `/api/qc/raw-material-testing/${lineId}/reports`
  const fileInput = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [number, setNumber] = useState(report?.report_number ?? '')
  const [reportDate, setReportDate] = useState(report?.report_date ?? '')
  const [receivedDate, setReceivedDate] = useState(report?.report_received_date ?? '')
  const [selected, setSelected] = useState<Record<string, TestsOption | ''>>(() =>
    Object.fromEntries((report?.heats ?? []).map(h => [h.entry_id, h.tests_covered ?? ''])),
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  function pickFile(f: File | null) {
    setError(null)
    if (!f) {
      setFile(null)
      return
    }
    const ext = attachmentExtension(f.name)
    if (!RMT_REPORT_TYPES[ext]) {
      setError(`"${f.name}" is not allowed. Only PDF, JPG and PNG files can be attached.`)
      if (fileInput.current) fileInput.current.value = ''
      return
    }
    if (f.size <= 0) {
      setError(`"${f.name}" is empty.`)
      if (fileInput.current) fileInput.current.value = ''
      return
    }
    if (f.size > PO_ATTACHMENT_MAX_BYTES) {
      setError(`"${f.name}" is larger than 20 MB.`)
      if (fileInput.current) fileInput.current.value = ''
      return
    }
    setFile(f)
  }

  function clientProblem(): string | null {
    if (Object.keys(selected).length === 0) return 'Select at least one Heat Number covered by this report.'
    if (reportDate) {
      if (reportDate > data.today) return 'Report Date cannot be in the future.'
      if (data.sample_sent_date && reportDate < data.sample_sent_date) {
        return `Report Date cannot be before the Sample Sent Date (${formatDate(data.sample_sent_date)}).`
      }
    }
    if (receivedDate) {
      if (!reportDate) return 'Enter the Report Date before the Report Received Date.'
      if (receivedDate > data.today) return 'Report Received Date cannot be in the future.'
      if (receivedDate < reportDate) return 'Report Received Date cannot be before the Report Date.'
    }
    return null
  }

  async function save() {
    const problem = clientProblem()
    if (problem) {
      setError(problem)
      return
    }
    setBusy(true)
    setError(null)
    try {
      let uploaded: { id: string; name: string } | null = null
      if (file) {
        const prepRes = await fetch(base, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'prepare', name: file.name, size: file.size }),
        })
        const prep = await prepRes.json().catch(() => ({}))
        if (!prepRes.ok) throw new Error(prep.error ?? `"${file.name}" could not be uploaded.`)
        const { error: upErr } = await createClient().storage.from(RMT_REPORT_BUCKET).uploadToSignedUrl(prep.path, prep.token, file)
        if (upErr) throw new Error(`"${file.name}" failed to upload: ${upErr.message}`)
        uploaded = { id: prep.fileId, name: file.name }
      }

      const res = await fetch(base, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save',
          report_id: report?.id ?? null,
          report_number: number.trim(),
          report_date: reportDate || null,
          report_received_date: receivedDate || null,
          file: uploaded,
          heats: Object.entries(selected).map(([entry_id, tests_covered]) => ({ entry_id, tests_covered })),
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error ?? 'Unable to save the report.')
      await onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save the report.')
    } finally {
      setBusy(false)
    }
  }

  const incompleteHint = !file && !report?.has_file ? 'No file attached yet — the report will stay incomplete.' : null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby="rmt-report-title" className="bg-white rounded-lg shadow-lg w-full max-w-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
          <h2 id="rmt-report-title" className="text-sm font-medium text-gray-900">{report ? 'Edit Report' : 'Add Report'}</h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="text-gray-400 hover:text-gray-700 disabled:opacity-50">
            <X size={16} />
          </button>
        </div>

        <div className="px-4 py-3 space-y-3 text-xs">
          <div>
            <label htmlFor="rmt-report-file" className="block text-[11px] text-gray-500 mb-1">Upload Report (PDF, JPG or PNG, max 20 MB)</label>
            <input
              ref={fileInput}
              id="rmt-report-file"
              type="file"
              accept={RMT_REPORT_ACCEPT}
              onChange={e => pickFile(e.target.files?.[0] ?? null)}
              className="block w-full text-xs text-gray-700 file:mr-3 file:px-2.5 file:py-1.5 file:rounded file:border file:border-gray-300 file:bg-white file:text-xs file:text-gray-700"
            />
            {report?.has_file && !file && (
              <p className="text-[11px] text-gray-500 mt-1">Saved file: {report.file_name}. Choose a file only to replace it.</p>
            )}
            {incompleteHint && <p className="text-[11px] text-amber-700 mt-1">{incompleteHint}</p>}
          </div>

          <div>
            <label htmlFor="rmt-report-number" className="block text-[11px] text-gray-500 mb-1">Report Number (laboratory reference)</label>
            <input
              id="rmt-report-number"
              value={number}
              maxLength={100}
              onChange={e => setNumber(e.target.value)}
              className="w-full border border-gray-200 rounded px-2 py-1.5 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="rmt-report-date" className="block text-[11px] text-gray-500 mb-1">Report Date (printed on report)</label>
              <input
                id="rmt-report-date"
                type="date"
                value={reportDate}
                min={data.sample_sent_date ?? undefined}
                max={data.today}
                onChange={e => setReportDate(e.target.value)}
                className="w-full border border-gray-200 rounded px-2 py-1.5 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400"
              />
            </div>
            <div>
              <label htmlFor="rmt-report-received" className="block text-[11px] text-gray-500 mb-1">Report Received Date (optional)</label>
              <input
                id="rmt-report-received"
                type="date"
                value={receivedDate}
                min={reportDate || undefined}
                max={data.today}
                onChange={e => setReceivedDate(e.target.value)}
                className="w-full border border-gray-200 rounded px-2 py-1.5 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400"
              />
            </div>
          </div>

          <fieldset>
            <legend className="block text-[11px] text-gray-500 mb-1">Heat Numbers covered and Tests Covered</legend>
            <div className="border border-gray-200 rounded divide-y divide-gray-100">
              {data.heats.length === 0 && <p className="p-2.5 text-gray-500">No Heat Numbers are saved on this receipt line.</p>}
              {data.heats.map(h => {
                const checked = h.entry_id in selected
                return (
                  <div key={h.entry_id} className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2">
                    <label className="flex items-center gap-2 text-gray-800">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={h.locked}
                        onChange={e =>
                          setSelected(prev => {
                            const next = { ...prev }
                            if (e.target.checked) next[h.entry_id] = ''
                            else delete next[h.entry_id]
                            return next
                          })
                        }
                      />
                      <span>{h.heat_no ?? '—'}</span>
                      <span className="text-gray-400">requested: {h.tests_requested ?? '—'}</span>
                      {h.locked && <span className="text-gray-500">(decision recorded)</span>}
                    </label>
                    <select
                      value={selected[h.entry_id] ?? ''}
                      disabled={!checked}
                      onChange={e => setSelected(prev => ({ ...prev, [h.entry_id]: e.target.value as TestsOption | '' }))}
                      aria-label={`Tests Covered for ${h.heat_no ?? 'heat'}`}
                      className="border border-gray-200 rounded px-2 py-1 text-xs text-gray-800 bg-white disabled:bg-gray-50 disabled:text-gray-400"
                    >
                      <option value="">Tests Covered…</option>
                      {TESTS_OPTIONS.map(o => (
                        <option key={o} value={o}>{o}</option>
                      ))}
                    </select>
                  </div>
                )
              })}
            </div>
            <p className="text-[11px] text-gray-500 mt-1">Only the Heats selected here are linked. Quantities and decisions are never merged.</p>
          </fieldset>

          {error && <Notice tone="red">{error}</Notice>}
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-gray-100">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="px-3 py-1.5 rounded border border-gray-300 text-gray-700 text-xs font-medium hover:bg-gray-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={busy}
            className="px-3 py-1.5 rounded bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  )
}
