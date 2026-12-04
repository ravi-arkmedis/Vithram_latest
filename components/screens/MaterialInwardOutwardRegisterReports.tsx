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
  PackageSearch,
  FileSpreadsheet,
} from 'lucide-react'
import {
  MaterialInwardOutwardRegisterSheet,
  EMPTY_MATERIAL_INWARD_OUTWARD_REGISTER,
  EMPTY_MATERIAL_INWARD_OUTWARD_ROW,
  type MaterialInwardOutwardRegisterData,
  type MaterialInwardOutwardRow,
} from './production/MaterialInwardOutwardRegisterSheet'
import { exportMaterialInwardOutwardRegisterToExcel } from './production/exportMaterialInwardOutwardRegister'

interface MaterialInwardOutwardRegisterRecord extends MaterialInwardOutwardRegisterData {
  id: string
  created_at: string
}

export function MaterialInwardOutwardRegisterReports({ orderId }: { orderId: string }) {
  const [reports, setReports] = useState<MaterialInwardOutwardRegisterRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [showNewModal, setShowNewModal] = useState(false)
  const [editingReport, setEditingReport] = useState<MaterialInwardOutwardRegisterRecord | null>(null)
  const [viewingReport, setViewingReport] = useState<MaterialInwardOutwardRegisterRecord | null>(null)
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false)
  const printAreaRef = useRef<HTMLDivElement>(null)

  async function handleDownloadPdf() {
    const node = printAreaRef.current
    if (!node || isDownloadingPdf || !viewingReport) return
    setIsDownloadingPdf(true)
    try {
      const { downloadElementAsPdf } = await import('@/lib/download-pdf')
      await downloadElementAsPdf(node, `Material-Inward-Outward-Register-${viewingReport.title || 'Report'}.pdf`)
    } catch (err) {
      console.error('[v0] Failed to generate material inward/outward register PDF:', err)
    } finally {
      setIsDownloadingPdf(false)
    }
  }

  const fetchReports = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await fetch(`/api/material-inward-outward-register?orderId=${orderId || 'none'}`)
      const json = await res.json()
      if (!res.ok) {
        setLoadError(json.error || 'Failed to load material inward/outward registers.')
        return
      }
      setReports(json.reports ?? [])
    } catch {
      setLoadError('Failed to load material inward/outward registers.')
    } finally {
      setLoading(false)
    }
  }, [orderId])

  useEffect(() => {
    fetchReports()
  }, [fetchReports])

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">STR-R-02 Material Inward &amp; Outward Register</h1>
          <p className="text-slate-500 mt-2">
            Fill in, save, and download Vithram &quot;Material Inward &amp; Outward Register&quot;
            (Doc No: STR/R/02) forms as PDF or Excel.
          </p>
        </div>
        <Button onClick={() => setShowNewModal(true)} className="gap-2 flex-shrink-0">
          <Plus className="w-4 h-4" />
          New Inward/Outward Register
        </Button>
      </div>

      {/* List of saved reports */}
      {loading ? (
        <Card className="p-8 text-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
          Loading material inward/outward registers...
        </Card>
      ) : loadError ? (
        <Card className="p-6 bg-red-50 border-red-200 text-red-800 flex items-start gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Couldn&apos;t load material inward/outward registers</p>
            <p className="text-sm mt-1">{loadError}</p>
          </div>
        </Card>
      ) : reports.length === 0 ? (
        <Card className="p-10 text-center">
          <PackageSearch className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="font-semibold text-slate-700">No material inward/outward registers yet</p>
          <p className="text-sm text-slate-500 mt-1">
            Click &quot;New Inward/Outward Register&quot; to fill out and save the first one.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {reports.map((r) => (
            <Card key={r.id} className="p-5 flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <span className="font-bold text-slate-900 uppercase">{r.title || 'Inward/Outward Register'}</span>
                <span className="text-xs text-slate-500 flex-shrink-0">
                  {r.created_at ? new Date(r.created_at).toLocaleDateString('en-GB') : ''}
                </span>
              </div>
              <div className="text-sm text-slate-700">
                <p>
                  <span className="text-slate-500">Doc No:</span> {r.doc_no} &nbsp;
                  <span className="text-slate-500">Rev:</span> {r.rev_no}
                </p>
                <p>
                  <span className="text-slate-500">Entries:</span> {r.rows?.length ?? 0} row
                  {r.rows?.length === 1 ? '' : 's'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 mt-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={() => setEditingReport(r)}
                >
                  Edit
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={() => setViewingReport(r)}
                >
                  View / Download
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* New register modal */}
      {(showNewModal || editingReport) && (
        <NewMaterialInwardOutwardRegisterModal
          orderId={orderId}
          initialReport={editingReport}
          onClose={() => {
            setShowNewModal(false)
            setEditingReport(null)
          }}
          onSaved={() => {
            setShowNewModal(false)
            setEditingReport(null)
            fetchReports()
          }}
        />
      )}

      {/* View / print / export modal */}
      {viewingReport && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-8"
          onClick={(e) => {
            if (e.target === e.currentTarget) setViewingReport(null)
          }}
          data-print-root
        >
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl mx-4 relative p-6">
            <div className="flex items-center justify-between mb-4 print:hidden">
              <h2 className="text-lg font-bold text-slate-900">
                Material Inward &amp; Outward Register {viewingReport.title ? `— ${viewingReport.title}` : ''}
              </h2>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-2"
                  onClick={() => exportMaterialInwardOutwardRegisterToExcel(viewingReport)}
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  Download Excel
                </Button>
                <Button size="sm" className="gap-2" onClick={handleDownloadPdf} disabled={isDownloadingPdf}>
                  {isDownloadingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
                  {isDownloadingPdf ? 'Downloading...' : 'Download PDF'}
                </Button>
                <button
                  onClick={() => setViewingReport(null)}
                  className="w-9 h-9 flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  <X className="w-5 h-5 text-slate-600" />
                </button>
              </div>
            </div>
            <div data-print-area ref={printAreaRef} className="overflow-x-auto">
              <MaterialInwardOutwardRegisterSheet data={viewingReport} editable={false} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function NewMaterialInwardOutwardRegisterModal({
  orderId,
  initialReport,
  onClose,
  onSaved,
}: {
  orderId: string
  initialReport: MaterialInwardOutwardRegisterRecord | null
  onClose: () => void
  onSaved: () => void
}) {
  const isEditing = Boolean(initialReport)
  const [form, setForm] = useState<MaterialInwardOutwardRegisterData>(() => initialReport ?? ({
    ...EMPTY_MATERIAL_INWARD_OUTWARD_REGISTER,
    rows: [{ ...EMPTY_MATERIAL_INWARD_OUTWARD_ROW }],
  }))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleFieldChange = (field: keyof Omit<MaterialInwardOutwardRegisterData, 'rows'>, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const handleRowChange = (rowIndex: number, field: keyof MaterialInwardOutwardRow, value: string) => {
    setForm((prev) => ({
      ...prev,
      rows: prev.rows.map((r, ri) => (ri !== rowIndex ? r : { ...r, [field]: value })),
    }))
  }

  const handleAddRow = () => {
    setForm((prev) => ({ ...prev, rows: [...prev.rows, { ...EMPTY_MATERIAL_INWARD_OUTWARD_ROW }] }))
  }

  /** Removes a row. Always leaves at least one empty row on the sheet. */
  const handleRemoveRow = (rowIndex: number) => {
    setForm((prev) => {
      const rows = prev.rows.filter((_, ri) => ri !== rowIndex)
      return { ...prev, rows: rows.length > 0 ? rows : [{ ...EMPTY_MATERIAL_INWARD_OUTWARD_ROW }] }
    })
  }

  const handleSave = async () => {
    setError(null)
    const hasAnyRow = form.rows.some((r) => Object.values(r).some((v) => v.trim() !== ''))
    if (!hasAnyRow) {
      setError('Please fill in at least one inward/outward entry before saving.')
      return
    }
    setSaving(true)
    try {
      const res = await fetch(
        isEditing ? `/api/material-inward-outward-register/${initialReport.id}` : '/api/material-inward-outward-register',
        {
          method: isEditing ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...form, orderId }),
        },
      )
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Failed to save material inward/outward register.')
        return
      }
      onSaved()
    } catch {
      setError('Unexpected error. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-8"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl mx-4 relative p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-slate-900">
            {isEditing ? 'Edit Material Inward & Outward Register' : 'New Material Inward & Outward Register'}
          </h2>
          <button
            onClick={onClose}
            className="w-9 h-9 flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5 text-slate-600" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg mb-4 flex gap-2 bg-red-50 border border-red-200 text-red-800">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span className="text-sm">{error}</span>
          </div>
        )}

        <div className="overflow-x-auto">
          <MaterialInwardOutwardRegisterSheet
            data={form}
            editable
            onFieldChange={handleFieldChange}
            onRowChange={handleRowChange}
            onAddRow={handleAddRow}
            onRemoveRow={handleRemoveRow}
          />
        </div>

        <div className="flex gap-2 pt-5 mt-2 border-t">
          <Button onClick={handleSave} disabled={saving} className="gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {saving ? 'Saving...' : 'Save Register'}
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  )
}
