'use client'

import React, { useEffect, useRef, useState } from 'react'
import useSWR from 'swr'
import { AlertCircle, Plus, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { PO_ATTACHMENT_MAX_BYTES, attachmentExtension } from '@/lib/po-attachments'
import { formatQuantity } from '@/lib/inventory/stock-rules'
import {
  DECISION_REASON_MAX,
  RMT_REPORT_ACCEPT,
  RMT_REPORT_BUCKET,
  RMT_REPORT_TYPES,
  TESTS_OPTIONS,
  rmtDecimals,
  type CorrectionContext,
} from '@/lib/qc/raw-material-testing'

const fetcher = async (url: string) => {
  const res = await fetch(url)
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error || 'Unable to load the correction details.')
  return json as CorrectionContext
}

interface ReportForm {
  key: string
  report_id: string | null
  report_number: string
  report_date: string
  report_received_date: string
  tests_covered: string
  file: { id: string; name: string } | null
  currentFileName: string | null
  unlink: boolean
  lockedReason: string | null
  sharedWith: string[]
  canUnlink: boolean
}

const inputClass =
  'w-full border border-gray-200 rounded px-2 py-1.5 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400 disabled:bg-gray-50 disabled:text-gray-500'

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-[11px] text-gray-500 mb-1">{label}</span>
      {children}
    </label>
  )
}

function ReadOnly({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] text-gray-500">{label}</p>
      <p className="text-xs text-gray-800">{value || '—'}</p>
    </div>
  )
}

export default function RawMaterialCorrectEntry({
  lineId,
  entryId,
  onClose,
  onSaved,
}: {
  lineId: string
  entryId: string
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const { data, error, isLoading } = useSWR(`/api/qc/raw-material-testing/${lineId}/correction?entry=${entryId}`, fetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    shouldRetryOnError: false,
  })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby="rmt-correct-title" className="bg-white rounded-lg shadow-lg w-full max-w-3xl my-4">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
          <h2 id="rmt-correct-title" className="text-sm font-medium text-gray-900">
            Correct Entry{data?.heat_no ? ` — Heat ${data.heat_no}` : ''}
          </h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="text-gray-400 hover:text-gray-700 disabled:opacity-50">
            <X size={16} />
          </button>
        </div>

        {isLoading && <p className="px-4 py-6 text-xs text-gray-500">Loading the saved details…</p>}
        {error && (
          <div className="px-4 py-4">
            <div role="alert" className="flex items-start gap-2 border border-red-200 bg-red-50 text-red-700 rounded px-3 py-2 text-xs">
              <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />
              <span>{(error as Error).message}</span>
            </div>
          </div>
        )}
        {data && (
          <CorrectionForm ctx={data} lineId={lineId} busy={busy} setBusy={setBusy} onClose={onClose} onSaved={onSaved} />
        )}
      </div>
    </div>
  )
}

function CorrectionForm({
  ctx,
  lineId,
  busy,
  setBusy,
  onClose,
  onSaved,
}: {
  ctx: CorrectionContext
  lineId: string
  busy: boolean
  setBusy: (b: boolean) => void
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const decimals = rmtDecimals(ctx.line.uom)
  const [heatNo, setHeatNo] = useState(ctx.heat_no ?? '')
  const [qty, setQty] = useState(ctx.material_qty === null ? '' : String(ctx.material_qty))
  const [tests, setTests] = useState<string>(ctx.tests_requested ?? '')
  const [lab, setLab] = useState(ctx.testing_lab ?? '')
  const [sentDate, setSentDate] = useState(ctx.sample_sent_date ?? '')
  const [reason, setReason] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const newCount = useRef(0)
  const [reports, setReports] = useState<ReportForm[]>(() =>
    ctx.reports.map(r => ({
      key: r.id,
      report_id: r.id,
      report_number: r.report_number ?? '',
      report_date: r.report_date ?? '',
      report_received_date: r.report_received_date ?? '',
      tests_covered: r.tests_covered ?? '',
      file: null,
      currentFileName: r.file_name,
      unlink: false,
      lockedReason: r.fields_locked_reason,
      sharedWith: r.shared_with,
      canUnlink: r.can_unlink,
    })),
  )

  const readOnlyAll = !ctx.eligible || !ctx.can_edit
  const sendingLocked = !!ctx.sending_locked_reason

  const patchReport = (key: string, patch: Partial<ReportForm>) =>
    setReports(list => list.map(r => (r.key === key ? { ...r, ...patch } : r)))

  async function uploadFile(key: string, file: File) {
    setFormError(null)
    const ext = attachmentExtension(file.name)
    if (!RMT_REPORT_TYPES[ext]) return setFormError(`"${file.name}" is not allowed. Only PDF, JPG and PNG report files can be attached.`)
    if (file.size <= 0) return setFormError(`"${file.name}" is empty.`)
    if (file.size > PO_ATTACHMENT_MAX_BYTES) return setFormError(`"${file.name}" is larger than 20 MB.`)
    setBusy(true)
    try {
      const prepRes = await fetch(`/api/qc/raw-material-testing/${lineId}/correction`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'prepare', name: file.name, size: file.size }),
      })
      const prep = await prepRes.json().catch(() => ({}))
      if (!prepRes.ok) return setFormError(prep.error ?? 'Could not start the upload.')
      const { error: upErr } = await createClient().storage.from(RMT_REPORT_BUCKET).uploadToSignedUrl(prep.path, prep.token, file)
      if (upErr) return setFormError(`Upload failed: ${upErr.message}`)
      patchReport(key, { file: { id: prep.fileId, name: file.name } })
    } finally {
      setBusy(false)
    }
  }

  function addNewReport() {
    newCount.current += 1
    const key = `new-${newCount.current}`
    setReports(list => [
      ...list,
      {
        key,
        report_id: null,
        report_number: '',
        report_date: '',
        report_received_date: '',
        tests_covered: '',
        file: null,
        currentFileName: null,
        unlink: false,
        lockedReason: null,
        sharedWith: [],
        canUnlink: false,
      },
    ])
  }

  function removeNewReport(key: string) {
    setReports(list => list.filter(r => r.key !== key))
  }

  async function save() {
    setFormError(null)
    if (!reason.trim()) return setFormError('Enter the reason for the correction.')
    if (!heatNo.trim()) return setFormError('Heat Number cannot be blank.')
    if (!qty.trim() || !(Number(qty) > 0)) return setFormError('Material Qty must be greater than zero.')
    if (!tests) return setFormError('Select Tests Requested (UT, Chemical or Both).')
    if (!lab.trim()) return setFormError('Enter the Testing Lab.')
    if (!sentDate) return setFormError('Select the Sample Sent Date.')

    const payload = {
      action: 'save',
      entry_id: ctx.entry_id,
      reason: reason.trim(),
      heat_no: heatNo.trim(),
      material_qty: qty.trim(),
      tests_requested: tests,
      testing_lab: lab.trim(),
      sample_sent_date: sentDate,
      reports: reports.map(r => {
        if (r.unlink) return { report_id: r.report_id, unlink: true }
        const base: Record<string, unknown> = { report_id: r.report_id, unlink: false, tests_covered: r.tests_covered }
        if (!r.lockedReason) {
          base.report_number = r.report_number
          base.report_date = r.report_date || null
          base.report_received_date = r.report_received_date || null
          if (r.file) base.file = r.file
        }
        return base
      }),
    }

    setBusy(true)
    try {
      const res = await fetch(`/api/qc/raw-material-testing/${lineId}/correction`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) return setFormError(json.error ?? 'Unable to save the correction.')
      const result = json.result as { no_change?: boolean; decision_withdrawn?: boolean; heat_no?: string } | null
      onSaved(
        result?.no_change
          ? 'No details were changed, so nothing was recorded.'
          : `Correction saved for Heat ${result?.heat_no ?? heatNo.trim()}.${result?.decision_withdrawn ? ' The earlier decision was withdrawn and the heat needs a fresh Quality review.' : ''}`,
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="px-4 py-3 space-y-4 text-xs">
        {ctx.blocked_reason && (
          <div role="alert" className="flex items-start gap-2 border border-amber-200 bg-amber-50 text-amber-800 rounded px-3 py-2">
            <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />
            <span>{ctx.blocked_reason}</span>
          </div>
        )}
        {!ctx.can_edit && (
          <div className="border border-amber-200 bg-amber-50 text-amber-800 rounded px-3 py-2">You do not have permission to correct Raw Material Testing entries.</div>
        )}
        {!ctx.blocked_reason && (
          <p className="text-gray-600">
            Saving withdraws this heat&apos;s current decision ({ctx.decision}) and returns it to Pending for a fresh Quality review. The earlier decision, the old values and the
            reason stay in History. Nothing is approved, received into stock or returned to the supplier by this correction.
          </p>
        )}

        <section aria-label="Inherited receipt details" className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-gray-50 border border-gray-100 rounded p-3">
          <ReadOnly label="GRN Number" value={ctx.line.grn_number ?? ''} />
          <ReadOnly label="Receipt Date" value={ctx.receipt_date ?? ''} />
          <ReadOnly label="Supplier" value={ctx.line.supplier_name ?? ''} />
          <ReadOnly label="Item" value={[ctx.line.item_code, ctx.line.item_name].filter(Boolean).join(' / ')} />
          <ReadOnly label="Received Qty" value={`${formatQuantity(ctx.line.received_qty, decimals)} ${ctx.line.uom ?? ''}`} />
          <ReadOnly label="UOM" value={ctx.line.uom ?? ''} />
        </section>

        <section aria-label="Heat details" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Heat Number">
            <input className={inputClass} value={heatNo} maxLength={100} disabled={readOnlyAll || busy} onChange={e => setHeatNo(e.target.value)} />
          </Field>
          <Field label={`Material Qty (${ctx.line.uom ?? ''})`}>
            <input
              className={inputClass}
              inputMode="decimal"
              value={qty}
              disabled={readOnlyAll || busy}
              onChange={e => setQty(e.target.value)}
            />
          </Field>
          <Field label="Tests Requested">
            <select className={inputClass} value={tests} disabled={readOnlyAll || busy} onChange={e => setTests(e.target.value)}>
              <option value="">Select</option>
              {TESTS_OPTIONS.map(t => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </Field>
          <div />
          <Field label="Testing Lab">
            <input className={inputClass} value={lab} maxLength={200} disabled={readOnlyAll || busy || sendingLocked} onChange={e => setLab(e.target.value)} />
          </Field>
          <Field label="Sample Sent Date">
            <input
              type="date"
              className={inputClass}
              value={sentDate}
              min={ctx.receipt_date ?? undefined}
              max={ctx.today}
              disabled={readOnlyAll || busy || sendingLocked}
              onChange={e => setSentDate(e.target.value)}
            />
          </Field>
          {ctx.sending_shared_with.length > 0 && (
            <p className="sm:col-span-2 text-[11px] text-gray-500">
              Testing Lab and Sample Sent Date are one sending shared with Heat {ctx.sending_shared_with.join(', ')}. Changing them changes it for every heat.
              {ctx.sending_locked_reason ? ` ${ctx.sending_locked_reason}` : ''}
            </p>
          )}
        </section>

        <section aria-label="Report entries" className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-medium text-gray-800">Report entries for this heat</h3>
            {!readOnlyAll && (
              <button
                type="button"
                onClick={addNewReport}
                disabled={busy}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                <Plus size={12} /> Add report
              </button>
            )}
          </div>
          {reports.length === 0 && <p className="text-gray-500">No report is linked to this heat yet.</p>}
          {reports.map(r => {
            const fieldsDisabled = readOnlyAll || busy || !!r.lockedReason || r.unlink
            return (
              <div key={r.key} className={`border rounded p-3 space-y-2 ${r.unlink ? 'border-gray-200 bg-gray-50' : 'border-gray-200'}`}>
                {r.sharedWith.length > 0 && (
                  <p className="text-[11px] text-gray-500">Shared with Heat {r.sharedWith.join(', ')}. Report details are common to all of them.</p>
                )}
                {r.lockedReason && <p className="text-[11px] text-amber-700">{r.lockedReason} Only this heat&apos;s Tests Covered can change.</p>}
                {r.unlink && <p className="text-[11px] text-gray-600">The link between this report and this heat will be removed. The report stays with the other heats.</p>}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Report Number">
                    <input className={inputClass} value={r.report_number} maxLength={100} disabled={fieldsDisabled} onChange={e => patchReport(r.key, { report_number: e.target.value })} />
                  </Field>
                  <Field label="Tests Covered (this heat)">
                    <select
                      className={inputClass}
                      value={r.tests_covered}
                      disabled={readOnlyAll || busy || r.unlink}
                      onChange={e => patchReport(r.key, { tests_covered: e.target.value })}
                    >
                      <option value="">Select</option>
                      {TESTS_OPTIONS.map(t => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Report Date">
                    <input type="date" className={inputClass} value={r.report_date} max={ctx.today} disabled={fieldsDisabled} onChange={e => patchReport(r.key, { report_date: e.target.value })} />
                  </Field>
                  <Field label="Report Received Date (optional)">
                    <input
                      type="date"
                      className={inputClass}
                      value={r.report_received_date}
                      max={ctx.today}
                      disabled={fieldsDisabled}
                      onChange={e => patchReport(r.key, { report_received_date: e.target.value })}
                    />
                  </Field>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] text-gray-500">
                    {r.file ? `New file: ${r.file.name}` : r.currentFileName ? `Current file: ${r.currentFileName} (kept in History if replaced)` : 'No file attached'}
                  </span>
                  {!fieldsDisabled && (
                    <label className="px-2 py-1 rounded border border-gray-300 text-gray-700 hover:bg-gray-50 cursor-pointer">
                      {r.currentFileName || r.file ? 'Replace file' : 'Attach file'}
                      <input
                        type="file"
                        accept={RMT_REPORT_ACCEPT}
                        className="sr-only"
                        onChange={e => {
                          const f = e.target.files?.[0]
                          e.target.value = ''
                          if (f) void uploadFile(r.key, f)
                        }}
                      />
                    </label>
                  )}
                  {!readOnlyAll && r.report_id && r.canUnlink && (
                    <button type="button" disabled={busy} onClick={() => patchReport(r.key, { unlink: !r.unlink })} className="px-2 py-1 rounded border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                      {r.unlink ? 'Keep link' : 'Remove link to this heat'}
                    </button>
                  )}
                  {!readOnlyAll && !r.report_id && (
                    <button type="button" disabled={busy} onClick={() => removeNewReport(r.key)} className="px-2 py-1 rounded border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                      Remove
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </section>

        {!readOnlyAll && (
          <div>
            <label htmlFor="rmt-correct-reason" className="block text-[11px] text-gray-500 mb-1">Reason for correction (required)</label>
            <textarea
              id="rmt-correct-reason"
              value={reason}
              maxLength={DECISION_REASON_MAX}
              rows={3}
              disabled={busy}
              onChange={e => setReason(e.target.value)}
              className={inputClass}
            />
          </div>
        )}

        {formError && (
          <div role="alert" className="flex items-start gap-2 border border-red-200 bg-red-50 text-red-700 rounded px-3 py-2">
            <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />
            <span>{formError}</span>
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2 px-4 py-3 border-t border-gray-100">
        <button type="button" onClick={onClose} disabled={busy} className="px-3 py-1.5 rounded border border-gray-300 text-xs text-gray-700 hover:bg-gray-50 disabled:opacity-50">
          Cancel
        </button>
        {!readOnlyAll && (
          <button type="button" onClick={save} disabled={busy} className="px-3 py-1.5 rounded bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50">
            {busy ? 'Saving…' : 'Save Correction'}
          </button>
        )}
      </div>
    </>
  )
}
