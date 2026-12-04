'use client'

import React, { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { PO_ATTACHMENT_MAX_BYTES, attachmentExtension, formatFileSize } from '@/lib/po-attachments'
import {
  CORRECTION_REASON_MAX,
  SUPPLIER_RETURN_BUCKET,
  SUPPLIER_RETURN_DOC_REF_MAX,
  SUPPLIER_RETURN_FILE_ACCEPT,
  SUPPLIER_RETURN_FILE_TYPES,
} from '@/lib/stores/supplier-return'
import { SupplierReturnHistory, useSupplierReturnDetail, type SupplierReturnDetail } from './SupplierReturnHistory'

const formatDate = (value: string | null | undefined) => {
  if (!value) return '—'
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

const formatQty = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 3 })

interface Props {
  heatSourceId: string
  onClose: () => void
  onSaved: () => Promise<unknown> | void
}

export default function SupplierReturnCorrectionDialog({ heatSourceId, onClose, onSaved }: Props) {
  const { data, error, isLoading, mutate } = useSupplierReturnDetail(heatSourceId)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="supplier-return-correct-title"
        className="bg-white rounded-lg shadow-lg w-full max-w-xl max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
          <h2 id="supplier-return-correct-title" className="text-sm font-medium text-gray-900">
            Correct Return
          </h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="text-gray-400 hover:text-gray-700 disabled:opacity-50">
            <X size={16} />
          </button>
        </div>

        {isLoading ? (
          <p className="px-4 py-6 text-xs text-gray-500">Loading the saved return…</p>
        ) : error || !data ? (
          <div className="px-4 py-4 space-y-3 text-xs">
            <p role="alert" className="text-red-700 leading-relaxed">
              {error?.message ?? 'The saved return could not be loaded.'}
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} className="px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50">
                Close
              </button>
              <button type="button" onClick={() => mutate()} className="px-3 py-1.5 text-xs font-medium text-white bg-gray-900 rounded-lg hover:bg-gray-800">
                Try again
              </button>
            </div>
          </div>
        ) : (
          <>
            {notice ? (
              <p role="status" className="mx-4 mt-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 leading-relaxed">
                {notice}
              </p>
            ) : null}
            <CorrectionForm
              key={data.saved.version}
              detail={data}
              busy={busy}
              setBusy={setBusy}
              onClose={onClose}
              onReload={async (message: string) => {
                setNotice(message)
                await mutate()
              }}
              onSaved={async () => {
                await mutate()
                await onSaved()
              }}
            />
          </>
        )}
      </div>
    </div>
  )
}

interface FormProps {
  detail: SupplierReturnDetail
  busy: boolean
  setBusy: (b: boolean) => void
  onClose: () => void
  onReload: (message: string) => Promise<unknown>
  onSaved: () => Promise<unknown>
}

function CorrectionForm({ detail, busy, setBusy, onClose, onReload, onSaved }: FormProps) {
  const s = detail.saved
  const [returnDate, setReturnDate] = useState(s.return_date)
  const [reference, setReference] = useState(s.document_reference)
  const [reason, setReason] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const submitting = useRef(false)
  const requestId = useRef(crypto.randomUUID())
  const fileInput = useRef<HTMLInputElement>(null)
  const dateInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    dateInput.current?.focus()
  }, [])

  const pickFile = (f: File | null) => {
    setError(null)
    if (!f) {
      setFile(null)
      return
    }
    const clear = () => {
      if (fileInput.current) fileInput.current.value = ''
    }
    if (!SUPPLIER_RETURN_FILE_TYPES[attachmentExtension(f.name)]) {
      setError(`"${f.name}" is not allowed. Only PDF, JPG and PNG files can be attached.`)
      clear()
      return
    }
    if (f.size <= 0) {
      setError(`"${f.name}" is empty.`)
      clear()
      return
    }
    if (f.size > PO_ATTACHMENT_MAX_BYTES) {
      setError(`"${f.name}" is larger than 20 MB.`)
      clear()
      return
    }
    setFile(f)
  }

  const removeFile = () => {
    setFile(null)
    setError(null)
    if (fileInput.current) fileInput.current.value = ''
  }

  const changed = returnDate !== s.return_date || reference.trim() !== s.document_reference.trim() || !!file

  const problem = (): string | null => {
    if (!returnDate) return 'Enter the Return Date.'
    if (returnDate > s.max_return_date) return 'Return Date cannot be in the future.'
    if (s.min_return_date && returnDate < s.min_return_date) {
      return `Return Date cannot be earlier than the Quality rejection date (${formatDate(s.min_return_date)}).`
    }
    if (!reference.trim()) return 'Enter the Return Document Reference.'
    if (reference.trim().length > SUPPLIER_RETURN_DOC_REF_MAX) {
      return `Return Document Reference can be at most ${SUPPLIER_RETURN_DOC_REF_MAX} characters.`
    }
    if (!changed) return 'Change the Return Date, Document Reference or document before saving.'
    if (!reason.trim()) return 'Enter the Correction Reason.'
    if (reason.trim().length > CORRECTION_REASON_MAX) return `Correction Reason can be at most ${CORRECTION_REASON_MAX} characters.`
    return null
  }

  const submit = async () => {
    if (submitting.current) return
    const p = problem()
    if (p) {
      setError(p)
      return
    }
    submitting.current = true
    setBusy(true)
    setError(null)
    try {
      let uploaded: { id: string; name: string } | null = null
      if (file) {
        const prepRes = await fetch('/api/stores/receiving/return/correct', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'prepare', heat_source_id: s.heat_source_id, name: file.name, size: file.size }),
        })
        const prep = await prepRes.json().catch(() => ({}))
        if (!prepRes.ok) throw new Error(prep.error ?? `"${file.name}" could not be uploaded. Nothing was changed.`)
        const { error: upErr } = await createClient().storage.from(SUPPLIER_RETURN_BUCKET).uploadToSignedUrl(prep.path, prep.token, file)
        if (upErr) throw new Error(`"${file.name}" failed to upload: ${upErr.message}. Nothing was changed. You can retry or remove the file.`)
        uploaded = { id: prep.fileId, name: file.name }
      }

      let res: Response
      try {
        res = await fetch('/api/stores/receiving/return/correct', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'correct',
            heat_source_id: s.heat_source_id,
            request_id: requestId.current,
            expected_version: s.version,
            return_date: returnDate,
            document_reference: reference.trim(),
            correction_reason: reason.trim(),
            file: uploaded,
          }),
        })
      } catch {
        await onReload(
          'The result of the last save is uncertain. The latest saved values and History are shown below - check them before correcting again. Your unsaved edits were cleared.',
        )
        submitting.current = false
        setBusy(false)
        return
      }
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        if (body.stale) {
          await onReload('This return was corrected by someone else after you opened it. The latest saved values are shown; your unsaved edits were cleared. Review them, then correct again if still needed.')
          submitting.current = false
          setBusy(false)
          return
        }
        throw new Error(body.error ?? `Saving failed (status ${res.status}). Nothing was changed.`)
      }
      await onSaved()
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save the correction. Nothing was changed.')
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  const liveProblem = problem()

  return (
    <>
      <div className="px-4 py-3 space-y-3 text-xs">
        <p className="text-gray-600 leading-relaxed">
          Fix a mistake in the saved return details. The returned quantity, Heat, GRN, Supplier and Item cannot be changed, and no stock is
          affected. Every correction is kept in History.
        </p>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg bg-gray-50 border border-gray-200 p-3">
          <div>
            <dt className="text-gray-500">GRN Number</dt>
            <dd className="text-gray-900 font-medium">{s.grn_number ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Supplier</dt>
            <dd className="text-gray-900">{s.supplier_name ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Item</dt>
            <dd className="text-gray-900">
              {s.item_code ?? '—'}
              {s.item_name ? ` · ${s.item_name}` : ''}
            </dd>
          </div>
          <div>
            <dt className="text-gray-500">Heat Number</dt>
            <dd className="text-gray-900 font-medium">{s.heat_no}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Returned Qty / UOM</dt>
            <dd className="text-gray-900 font-medium">
              {formatQty(s.returned_qty)} {s.uom ?? ''}
            </dd>
          </div>
          <div>
            <dt className="text-gray-500">Recorded</dt>
            <dd className="text-gray-900">
              {formatDate(s.recorded_at)}
              {s.recorded_by_name ? ` · ${s.recorded_by_name}` : ''}
            </dd>
          </div>
          <div className="col-span-2">
            <dt className="text-gray-500">Rejection reason</dt>
            <dd className="text-gray-900 whitespace-pre-wrap">{s.rejection_reason ?? '—'}</dd>
          </div>
        </dl>

        <div>
          <label htmlFor="supplier-return-correct-date" className="block text-[11px] text-gray-500 mb-1">
            Return Date <span className="text-red-600">*</span>
          </label>
          <input
            ref={dateInput}
            id="supplier-return-correct-date"
            type="date"
            required
            value={returnDate}
            min={s.min_return_date ?? undefined}
            max={s.max_return_date}
            onChange={e => setReturnDate(e.target.value)}
            disabled={busy}
            className="px-2 py-1.5 text-xs border border-gray-300 rounded-lg bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div>
          <label htmlFor="supplier-return-correct-ref" className="block text-[11px] text-gray-500 mb-1">
            Return Document Reference <span className="text-red-600">*</span>
          </label>
          <input
            id="supplier-return-correct-ref"
            type="text"
            required
            maxLength={SUPPLIER_RETURN_DOC_REF_MAX}
            value={reference}
            onChange={e => setReference(e.target.value)}
            disabled={busy}
            className="w-full px-2 py-1.5 text-xs border border-gray-300 rounded-lg bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div>
          <label htmlFor="supplier-return-correct-file" className="block text-[11px] text-gray-500 mb-1">
            Return Document (optional; PDF, JPG or PNG, max 20 MB)
          </label>
          <p className="mb-1 text-gray-700">
            Current: {s.has_file ? (s.file_name ?? 'Document attached') : 'None attached'}
            {s.has_file ? ' — choosing a new file replaces it; the earlier file stays in History.' : ''}
          </p>
          <input
            ref={fileInput}
            id="supplier-return-correct-file"
            type="file"
            accept={SUPPLIER_RETURN_FILE_ACCEPT}
            disabled={busy}
            onChange={e => pickFile(e.target.files?.[0] ?? null)}
            className="block w-full text-xs text-gray-700 file:mr-3 file:px-3 file:py-1.5 file:text-xs file:border file:border-gray-300 file:rounded-lg file:bg-white"
          />
          {file ? (
            <p className="mt-1 text-gray-700 flex items-center gap-2">
              <span>
                {file.name} ({formatFileSize(file.size)})
              </span>
              <button type="button" onClick={removeFile} disabled={busy} className="text-blue-700 hover:underline disabled:opacity-50">
                Remove
              </button>
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="supplier-return-correct-reason" className="block text-[11px] text-gray-500 mb-1">
            Correction Reason <span className="text-red-600">*</span>
          </label>
          <textarea
            id="supplier-return-correct-reason"
            required
            rows={2}
            maxLength={CORRECTION_REASON_MAX}
            value={reason}
            onChange={e => setReason(e.target.value)}
            disabled={busy}
            placeholder="Why are these details being corrected?"
            className="w-full px-2 py-1.5 text-xs border border-gray-300 rounded-lg bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {error ? (
          <p role="alert" className="text-red-600 leading-relaxed">
            {error}
          </p>
        ) : null}

        <SupplierReturnHistory detail={detail} />
      </div>

      <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-gray-100">
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          className="px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-60"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={submit}
          disabled={busy || !!liveProblem}
          title={liveProblem ?? undefined}
          className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {busy ? 'Saving…' : 'Save Correction'}
        </button>
      </div>
    </>
  )
}
