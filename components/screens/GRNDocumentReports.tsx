'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  Plus,
  X,
  Printer,
  AlertCircle,
  Loader2,
  FileText,
  FileSpreadsheet,
  Check,
  CloudUpload,
} from 'lucide-react'
import {
  GRNDocumentSheet,
  EMPTY_GRN_DOCUMENT,
  EMPTY_GRN_DOCUMENT_ROW,
  type GRNDocumentData,
  type GRNDocumentItemRow,
} from './production/GRNDocumentSheet'
import { exportGRNDocumentToExcel } from './production/exportGRNDocument'

interface GRNDocumentRecord extends GRNDocumentData {
  id: string
  created_at: string
  updated_at: string
}

const AUTOSAVE_DELAY_MS = 1200

export function GRNDocumentReports({ orderId }: { orderId: string }) {
  const [reports, setReports] = useState<GRNDocumentRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [editingReport, setEditingReport] = useState<GRNDocumentRecord | null>(null)

  const fetchReports = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await fetch(`/api/grn-documents?orderId=${orderId || 'none'}`)
      const json = await res.json()
      if (!res.ok) {
        setLoadError(json.error || 'Failed to load GRNs.')
        return
      }
      setReports(json.reports ?? [])
    } catch {
      setLoadError('Failed to load GRNs.')
    } finally {
      setLoading(false)
    }
  }, [orderId])

  useEffect(() => {
    fetchReports()
  }, [fetchReports])

  const handleNewGRN = async () => {
    setCreating(true)
    try {
      const res = await fetch('/api/grn-documents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...EMPTY_GRN_DOCUMENT, orderId }),
      })
      const json = await res.json()
      if (res.ok && json.report) {
        setEditingReport(json.report)
        setReports((prev) => [json.report, ...prev])
      }
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Goods Received Note (GRN)</h1>
          <p className="text-slate-500 mt-2">
            Fill in a Vithram &quot;Goods Received Note&quot; — every change autosaves as a draft, so you
            can come back and finish it anytime. Download or print any saved GRN below.
          </p>
        </div>
        <Button onClick={handleNewGRN} disabled={creating} className="gap-2 flex-shrink-0">
          {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          {creating ? 'Creating...' : 'New GRN'}
        </Button>
      </div>

      {/* List of saved reports */}
      {loading ? (
        <Card className="p-8 text-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
          Loading GRNs...
        </Card>
      ) : loadError ? (
        <Card className="p-6 bg-red-50 border-red-200 text-red-800 flex items-start gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Couldn&apos;t load GRNs</p>
            <p className="text-sm mt-1">{loadError}</p>
          </div>
        </Card>
      ) : reports.length === 0 ? (
        <Card className="p-10 text-center">
          <FileText className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="font-semibold text-slate-700">No GRNs yet</p>
          <p className="text-sm text-slate-500 mt-1">
            Click &quot;New GRN&quot; to start filling one out — it saves automatically as you go.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {reports.map((r) => (
            <Card key={r.id} className="p-5 flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <span className="font-bold text-slate-900">
                  {r.supplier_name || r.grn_no || 'Goods Received Note'}
                </span>
                <span
                  className={`text-xs font-semibold px-2 py-0.5 rounded-full flex-shrink-0 ${
                    r.status === 'Saved'
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-amber-100 text-amber-700'
                  }`}
                >
                  {r.status === 'Saved' ? 'Saved' : 'Draft'}
                </span>
              </div>
              <div className="text-sm text-slate-700">
                {r.grn_no && (
                  <p>
                    <span className="text-slate-500">GRN No:</span> {r.grn_no}
                  </p>
                )}
                {r.po_dc_no && (
                  <p>
                    <span className="text-slate-500">PO/DC No:</span> {r.po_dc_no}
                  </p>
                )}
                <p>
                  <span className="text-slate-500">Items:</span>{' '}
                  {r.rows?.filter((row) => row.process_description.trim() !== '').length ?? 0} row
                  {r.rows?.filter((row) => row.process_description.trim() !== '').length === 1 ? '' : 's'}
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  Updated {r.updated_at ? new Date(r.updated_at).toLocaleString('en-GB') : ''}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="mt-2 gap-2 self-start"
                onClick={() => setEditingReport(r)}
              >
                Open / Edit
              </Button>
            </Card>
          ))}
        </div>
      )}

      {/* Editable + autosaving GRN modal */}
      {editingReport && (
        <GRNDocumentEditorModal
          report={editingReport}
          onClose={() => {
            setEditingReport(null)
            fetchReports()
          }}
          onSaved={(updated) => {
            setReports((prev) => prev.map((r) => (r.id === updated.id ? { ...r, ...updated } : r)))
          }}
        />
      )}
    </div>
  )
}

function GRNDocumentEditorModal({
  report,
  onClose,
  onSaved,
}: {
  report: GRNDocumentRecord
  onClose: () => void
  onSaved: (updated: GRNDocumentRecord) => void
}) {
  const [form, setForm] = useState<GRNDocumentData>(() => ({
    ...report,
    rows: report.rows?.length > 0 ? report.rows : [{ ...EMPTY_GRN_DOCUMENT_ROW }],
  }))
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'dirty' | 'error'>('saved')

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latestFormRef = useRef(form)
  latestFormRef.current = form

  const persist = useCallback(
    async (data: GRNDocumentData, markSaved = false) => {
      setSaveState('saving')
      try {
        const res = await fetch(`/api/grn-documents/${report.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(markSaved ? { ...data, status: 'Saved' } : data),
        })
        const json = await res.json()
        if (!res.ok) {
          setSaveState('error')
          return
        }
        setSaveState('saved')
        onSaved(json.report)
        if (markSaved) setForm((prev) => ({ ...prev, status: 'Saved' }))
      } catch {
        setSaveState('error')
      }
    },
    [report.id, onSaved],
  )

  // Debounced autosave — fires ~1.2s after the last edit, and always
  // flushes on unmount/close so no in-progress edit is ever lost.
  useEffect(() => {
    setSaveState('dirty')
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      persist(latestFormRef.current)
    }, AUTOSAVE_DELAY_MS)
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form])

  const handleClose = () => {
    if (timerRef.current) clearTimeout(timerRef.current)
    persist(latestFormRef.current)
    onClose()
  }

  const handleFieldChange = (field: keyof Omit<GRNDocumentData, 'rows'>, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const handleRowChange = (rowIndex: number, field: keyof GRNDocumentItemRow, value: string) => {
    setForm((prev) => ({
      ...prev,
      rows: prev.rows.map((r, ri) => (ri !== rowIndex ? r : { ...r, [field]: value })),
    }))
  }

  const handleAddRow = () => {
    setForm((prev) => ({ ...prev, rows: [...prev.rows, { ...EMPTY_GRN_DOCUMENT_ROW }] }))
  }

  const handleRemoveRow = (rowIndex: number) => {
    setForm((prev) => {
      const rows = prev.rows.filter((_, ri) => ri !== rowIndex)
      return { ...prev, rows: rows.length > 0 ? rows : [{ ...EMPTY_GRN_DOCUMENT_ROW }] }
    })
  }

  const handleSaveNow = () => {
    if (timerRef.current) clearTimeout(timerRef.current)
    persist(latestFormRef.current, true)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-8"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose()
      }}
      data-print-root
    >
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl mx-4 relative p-6">
        <div className="flex items-center justify-between mb-4 print:hidden flex-wrap gap-2">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-bold text-slate-900">
              {form.grn_no ? `GRN — ${form.grn_no}` : 'Goods Received Note'}
            </h2>
            <SaveIndicator state={saveState} />
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" className="gap-2" onClick={handleSaveNow}>
              <CloudUpload className="w-4 h-4" />
              Save
            </Button>
            <Button size="sm" variant="outline" className="gap-2" onClick={() => exportGRNDocumentToExcel(form)}>
              <FileSpreadsheet className="w-4 h-4" />
              Download Excel
            </Button>
            <Button size="sm" className="gap-2" onClick={() => window.print()}>
              <Printer className="w-4 h-4" />
              Print / Download PDF
            </Button>
            <button
              onClick={handleClose}
              className="w-9 h-9 flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
            >
              <X className="w-5 h-5 text-slate-600" />
            </button>
          </div>
        </div>

        <div data-print-area className="overflow-x-auto">
          <GRNDocumentSheet
            data={form}
            editable
            onFieldChange={handleFieldChange}
            onRowChange={handleRowChange}
            onAddRow={handleAddRow}
            onRemoveRow={handleRemoveRow}
          />
        </div>
      </div>
    </div>
  )
}

function SaveIndicator({ state }: { state: 'saved' | 'saving' | 'dirty' | 'error' }) {
  if (state === 'saving') {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-slate-500">
        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving...
      </span>
    )
  }
  if (state === 'error') {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-red-600">
        <AlertCircle className="w-3.5 h-3.5" /> Couldn&apos;t save — check connection
      </span>
    )
  }
  if (state === 'dirty') {
    return <span className="text-xs text-slate-400">Unsaved changes...</span>
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs text-emerald-600">
      <Check className="w-3.5 h-3.5" /> All changes saved
    </span>
  )
}
