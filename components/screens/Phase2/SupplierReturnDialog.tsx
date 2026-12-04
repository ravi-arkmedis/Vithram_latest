'use client'

import React, { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { PO_ATTACHMENT_MAX_BYTES, attachmentExtension, formatFileSize } from '@/lib/po-attachments'
import {
  SUPPLIER_RETURN_BUCKET,
  SUPPLIER_RETURN_DOC_REF_MAX,
  SUPPLIER_RETURN_FILE_ACCEPT,
  SUPPLIER_RETURN_FILE_TYPES,
} from '@/lib/stores/supplier-return'

export interface SupplierReturnTarget {
  heat_source_id: string
  grn_number: string | null
  receipt_date: string | null
  supplier_name: string | null
  item_code: string | null
  item_name: string | null
  heat_no: string
  material_qty: number
  uom: string | null
  rejection_reason: string | null
  decided_by_name: string | null
  decided_at: string | null
  min_return_date?: string | null
  max_return_date?: string | null
  testing: {
    testing_lab: string | null
    tests_requested: string | null
    reports: { report_number: string | null; report_date: string | null; tests_covered: string | null }[]
  }
}

const formatDate = (value: string | null | undefined) => {
  if (!value) return '—'
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

const formatQty = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 3 })

interface Props {
  row: SupplierReturnTarget
  onClose: () => void
  onRecorded: () => Promise<unknown> | void
  onRefresh: () => Promise<unknown> | void
}

export default function SupplierReturnDialog({ row, onClose, onRecorded, onRefresh }: Props) {
  const [returnDate, setReturnDate] = useState(row.max_return_date ?? '')
  const [reference, setReference] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submitting = useRef(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const dateInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    dateInput.current?.focus()
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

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

  const problem = (): string | null => {
    if (!returnDate) return 'Enter the Return Date.'
    if (row.max_return_date && returnDate > row.max_return_date) return 'Return Date cannot be in the future.'
    if (row.min_return_date && returnDate < row.min_return_date) {
      return `Return Date cannot be earlier than the Quality rejection date (${formatDate(row.min_return_date)}).`
    }
    if (!reference.trim()) return 'Enter the Return Document Reference.'
    if (reference.trim().length > SUPPLIER_RETURN_DOC_REF_MAX) {
      return `Return Document Reference can be at most ${SUPPLIER_RETURN_DOC_REF_MAX} characters.`
    }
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
        const prepRes = await fetch('/api/stores/receiving/return', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'prepare', heat_source_id: row.heat_source_id, name: file.name, size: file.size }),
        })
        const prep = await prepRes.json().catch(() => ({}))
        if (!prepRes.ok) throw new Error(prep.error ?? `"${file.name}" could not be uploaded. Nothing was recorded.`)
        const { error: upErr } = await createClient().storage.from(SUPPLIER_RETURN_BUCKET).uploadToSignedUrl(prep.path, prep.token, file)
        if (upErr) throw new Error(`"${file.name}" failed to upload: ${upErr.message}. Nothing was recorded. You can retry or remove the file.`)
        uploaded = { id: prep.fileId, name: file.name }
      }

      let res: Response
      try {
        res = await fetch('/api/stores/receiving/return', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'record',
            heat_source_id: row.heat_source_id,
            return_date: returnDate,
            document_reference: reference.trim(),
            file: uploaded,
          }),
        })
      } catch {
        await onRefresh()
        throw new Error('The result is uncertain. The list was reloaded; check this heat\u2019s status before trying again.')
      }
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        if (body.already_returned) await onRefresh()
        throw new Error(body.error ?? `Recording failed (status ${res.status}). Nothing was recorded.`)
      }
      await onRecorded()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to record the supplier return. Nothing was recorded.')
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  const liveProblem = problem()

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="supplier-return-title"
        className="bg-white rounded-lg shadow-lg w-full max-w-xl max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
          <h2 id="supplier-return-title" className="text-sm font-medium text-gray-900">
            Record Supplier Return
          </h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="text-gray-400 hover:text-gray-700 disabled:opacity-50">
            <X size={16} />
          </button>
        </div>

        <div className="px-4 py-3 space-y-3 text-xs">
          <p className="text-gray-600 leading-relaxed">
            Confirm that the full rejected quantity of this heat was physically returned to the supplier. This is not a stock receipt or a stock
            deduction, and it cannot be undone from here.
          </p>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg bg-gray-50 border border-gray-200 p-3">
            <div>
              <dt className="text-gray-500">GRN Number</dt>
              <dd className="text-gray-900 font-medium">{row.grn_number ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Receipt Date</dt>
              <dd className="text-gray-900">{formatDate(row.receipt_date)}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Supplier</dt>
              <dd className="text-gray-900">{row.supplier_name ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Item</dt>
              <dd className="text-gray-900">
                {row.item_code ?? '—'}
                {row.item_name ? ` · ${row.item_name}` : ''}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500">Heat Number</dt>
              <dd className="text-gray-900 font-medium">{row.heat_no}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Returned Qty / UOM</dt>
              <dd className="text-gray-900 font-medium">
                {formatQty(row.material_qty)} {row.uom ?? ''}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500">Rejected by</dt>
              <dd className="text-gray-900">
                {row.decided_by_name ?? '—'} · {formatDate(row.decided_at)}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500">Testing record</dt>
              <dd className="text-gray-900">
                {row.testing.testing_lab ?? '—'}
                {row.testing.tests_requested ? ` · ${row.testing.tests_requested}` : ''}
                {row.testing.reports.length > 0
                  ? ` · ${row.testing.reports.map(rep => rep.report_number ?? 'No number').join(', ')}`
                  : ''}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-gray-500">Rejection reason</dt>
              <dd className="text-gray-900 whitespace-pre-wrap">{row.rejection_reason ?? '—'}</dd>
            </div>
          </dl>

          <div>
            <label htmlFor="supplier-return-date" className="block text-[11px] text-gray-500 mb-1">
              Return Date <span className="text-red-600">*</span>
            </label>
            <input
              ref={dateInput}
              id="supplier-return-date"
              type="date"
              required
              value={returnDate}
              min={row.min_return_date ?? undefined}
              max={row.max_return_date ?? undefined}
              onChange={e => setReturnDate(e.target.value)}
              disabled={busy}
              className="px-2 py-1.5 text-xs border border-gray-300 rounded-lg bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label htmlFor="supplier-return-ref" className="block text-[11px] text-gray-500 mb-1">
              Return Document Reference <span className="text-red-600">*</span>
            </label>
            <input
              id="supplier-return-ref"
              type="text"
              required
              maxLength={SUPPLIER_RETURN_DOC_REF_MAX}
              value={reference}
              onChange={e => setReference(e.target.value)}
              disabled={busy}
              placeholder="e.g. delivery challan / gate pass / transporter LR number"
              className="w-full px-2 py-1.5 text-xs border border-gray-300 rounded-lg bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label htmlFor="supplier-return-file" className="block text-[11px] text-gray-500 mb-1">
              Attach Return Document (optional; PDF, JPG or PNG, max 20 MB)
            </label>
            <input
              ref={fileInput}
              id="supplier-return-file"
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

          {error ? (
            <p role="alert" className="text-red-600 leading-relaxed">
              {error}
            </p>
          ) : null}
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
            className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {busy ? 'Recording…' : 'Record Supplier Return'}
          </button>
        </div>
      </div>
    </div>
  )
}
