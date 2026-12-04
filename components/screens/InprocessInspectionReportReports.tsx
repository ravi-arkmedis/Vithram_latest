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
  Search,
  FileSpreadsheet,
} from 'lucide-react'
import {
  InprocessInspectionReportSheet,
  EMPTY_INPROCESS_INSPECTION,
  EMPTY_INPROCESS_INSPECTION_ROW,
  type InprocessInspectionData,
  type InprocessInspectionRow,
} from './production/InprocessInspectionReportSheet'
import { exportInprocessInspectionReportToExcel } from './production/exportInprocessInspectionReport'

interface InprocessInspectionRecord extends InprocessInspectionData {
  id: string
  created_at: string
}

export function InprocessInspectionReportReports({ orderId }: { orderId: string }) {
  const [reports, setReports] = useState<InprocessInspectionRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [showNewModal, setShowNewModal] = useState(false)
  const [editingReport, setEditingReport] = useState<InprocessInspectionRecord | null>(null)
  const [viewingReport, setViewingReport] = useState<InprocessInspectionRecord | null>(null)
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false)
  const printAreaRef = useRef<HTMLDivElement>(null)

  async function handleDownloadPdf() {
    const node = printAreaRef.current
    if (!node || isDownloadingPdf || !viewingReport) return
    setIsDownloadingPdf(true)
    try {
      const { downloadElementAsPdf } = await import('@/lib/download-pdf')
      await downloadElementAsPdf(node, `Inprocess-Inspection-Report-${viewingReport.title || 'Report'}.pdf`)
    } catch (err) {
      console.error('[v0] Failed to generate inprocess inspection report PDF:', err)
    } finally {
      setIsDownloadingPdf(false)
    }
  }

  const fetchReports = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await fetch(`/api/inprocess-inspection-reports?orderId=${orderId || 'none'}`)
      const json = await res.json()
      if (!res.ok) {
        setLoadError(json.error || 'Failed to load inprocess inspection reports.')
        return
      }
      setReports(json.reports ?? [])
    } catch {
      setLoadError('Failed to load inprocess inspection reports.')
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
          <h1 className="text-3xl font-bold text-slate-900">QCD-R-03 Inprocess Inspection Report</h1>
          <p className="text-slate-500 mt-2">
            Fill in, save, and download Vithram &quot;Inprocess Inspection Report&quot; (Doc No: QCD/R/03)
            forms as PDF or Excel.
          </p>
        </div>
        <Button onClick={() => setShowNewModal(true)} className="gap-2 flex-shrink-0">
          <Plus className="w-4 h-4" />
          New Inprocess Inspection Report
        </Button>
      </div>

      {/* List of saved reports */}
      {loading ? (
        <Card className="p-8 text-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
          Loading inprocess inspection reports...
        </Card>
      ) : loadError ? (
        <Card className="p-6 bg-red-50 border-red-200 text-red-800 flex items-start gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Couldn&apos;t load inprocess inspection reports</p>
            <p className="text-sm mt-1">{loadError}</p>
          </div>
        </Card>
      ) : reports.length === 0 ? (
        <Card className="p-10 text-center">
          <Search className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="font-semibold text-slate-700">No inprocess inspection reports yet</p>
          <p className="text-sm text-slate-500 mt-1">
            Click &quot;New Inprocess Inspection Report&quot; to fill out and save the first one.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {reports.map((r) => (
            <Card key={r.id} className="p-5 flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <span className="font-bold text-slate-900 uppercase">{r.title || 'Inprocess Inspection Report'}</span>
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
                  <span className="text-slate-500">Part No & Name:</span> {r.part_no_name || '—'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 mt-2">
                <Button variant="outline" size="sm" className="gap-2" onClick={() => setEditingReport(r)}>
                  Edit
                </Button>
                <Button variant="outline" size="sm" className="gap-2" onClick={() => setViewingReport(r)}>
                  View / Download
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* New / edit inprocess inspection report modal */}
      {(showNewModal || editingReport) && (
        <NewInprocessInspectionReportModal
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
                Inprocess Inspection Report {viewingReport.title ? `— ${viewingReport.title}` : ''}
              </h2>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-2"
                  onClick={() => exportInprocessInspectionReportToExcel(viewingReport)}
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
              <InprocessInspectionReportSheet data={viewingReport} editable={false} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function NewInprocessInspectionReportModal({
  orderId,
  initialReport,
  onClose,
  onSaved,
}: {
  orderId: string
  initialReport: InprocessInspectionRecord | null
  onClose: () => void
  onSaved: () => void
}) {
  const isEditing = Boolean(initialReport)
  const [form, setForm] = useState<InprocessInspectionData>(() => initialReport ?? ({
    ...EMPTY_INPROCESS_INSPECTION,
    dimensional_rows: EMPTY_INPROCESS_INSPECTION.dimensional_rows.map((r) => ({ ...r })),
    visual_rows: EMPTY_INPROCESS_INSPECTION.visual_rows.map((r) => ({ ...r })),
  }))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleFieldChange = (
    field: keyof Omit<InprocessInspectionData, 'dimensional_rows' | 'visual_rows'>,
    value: string,
  ) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const handleRowChange = (
    section: 'dimensional_rows' | 'visual_rows',
    rowIndex: number,
    field: keyof InprocessInspectionRow,
    value: string,
  ) => {
    setForm((prev) => ({
      ...prev,
      [section]: prev[section].map((r, ri) => (ri !== rowIndex ? r : { ...r, [field]: value })),
    }))
  }

  const handleAddRow = (section: 'dimensional_rows' | 'visual_rows') => {
    setForm((prev) => ({ ...prev, [section]: [...prev[section], { ...EMPTY_INPROCESS_INSPECTION_ROW }] }))
  }

  /** Removes a row from a section. Always leaves at least one empty row in that section. */
  const handleRemoveRow = (section: 'dimensional_rows' | 'visual_rows', rowIndex: number) => {
    setForm((prev) => {
      const rows = prev[section].filter((_, ri) => ri !== rowIndex)
      return { ...prev, [section]: rows.length > 0 ? rows : [{ ...EMPTY_INPROCESS_INSPECTION_ROW }] }
    })
  }

  const handleSave = async () => {
    setError(null)
    setSaving(true)
    try {
      const res = await fetch(
        isEditing
          ? `/api/inprocess-inspection-reports/${initialReport.id}`
          : '/api/inprocess-inspection-reports',
        {
          method: isEditing ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...form, orderId }),
        },
      )
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Failed to save inprocess inspection report.')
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
            {isEditing ? 'Edit Inprocess Inspection Report' : 'New Inprocess Inspection Report'}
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
          <InprocessInspectionReportSheet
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
            {saving ? 'Saving...' : 'Save Inprocess Inspection Report'}
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  )
}
