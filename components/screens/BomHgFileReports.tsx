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
  ListTree,
  FileSpreadsheet,
} from 'lucide-react'
import {
  BomHgFileSheet,
  EMPTY_BOM_HG_FILE,
  EMPTY_BOM_HG_ITEM_ROW,
  EMPTY_BOM_HG_SECTION_ROW,
  type BomHgFileData,
  type BomHgFileRow,
} from './production/BomHgFileSheet'
import { exportBomHgFileToExcel } from './production/exportBomHgFile'

interface BomHgFileRecord extends BomHgFileData {
  id: string
  created_at: string
}

export function BomHgFileReports({ orderId }: { orderId: string }) {
  const [reports, setReports] = useState<BomHgFileRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [showNewModal, setShowNewModal] = useState(false)
  const [viewingReport, setViewingReport] = useState<BomHgFileRecord | null>(null)
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false)
  const printAreaRef = useRef<HTMLDivElement>(null)

  async function handleDownloadPdf() {
    const node = printAreaRef.current
    if (!node || isDownloadingPdf || !viewingReport) return
    setIsDownloadingPdf(true)
    try {
      const { downloadElementAsPdf } = await import('@/lib/download-pdf')
      await downloadElementAsPdf(node, `BOM-HG-File-${viewingReport.item_name || 'Report'}.pdf`)
    } catch (err) {
      console.error('[v0] Failed to generate BOM HG File PDF:', err)
    } finally {
      setIsDownloadingPdf(false)
    }
  }

  const fetchReports = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await fetch(`/api/bom-hg-files?orderId=${orderId || 'none'}`)
      const json = await res.json()
      if (!res.ok) {
        setLoadError(json.error || 'Failed to load BOM HG File forms.')
        return
      }
      setReports(json.reports ?? [])
    } catch {
      setLoadError('Failed to load BOM HG File forms.')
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
          <h1 className="text-3xl font-bold text-slate-900">BOM HG File</h1>
          <p className="text-slate-500 mt-2">
            Fill in, save, and download Vithram &quot;Part List For&quot; (BOM HG File) forms as PDF or
            Excel.
          </p>
        </div>
        <Button onClick={() => setShowNewModal(true)} className="gap-2 flex-shrink-0">
          <Plus className="w-4 h-4" />
          New BOM HG File
        </Button>
      </div>

      {/* List of saved reports */}
      {loading ? (
        <Card className="p-8 text-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
          Loading BOM HG File forms...
        </Card>
      ) : loadError ? (
        <Card className="p-6 bg-red-50 border-red-200 text-red-800 flex items-start gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Couldn&apos;t load BOM HG File forms</p>
            <p className="text-sm mt-1">{loadError}</p>
          </div>
        </Card>
      ) : reports.length === 0 ? (
        <Card className="p-10 text-center">
          <ListTree className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="font-semibold text-slate-700">No BOM HG File forms yet</p>
          <p className="text-sm text-slate-500 mt-1">
            Click &quot;New BOM HG File&quot; to fill out and save the first one.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {reports.map((r) => {
            const itemRowCount = r.rows?.filter((row) => row.kind !== 'section').length ?? 0
            return (
              <Card key={r.id} className="p-5 flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-bold text-slate-900">Part List For {r.item_name || 'Untitled'}</span>
                  <span className="text-xs text-slate-500 flex-shrink-0">
                    {r.created_at ? new Date(r.created_at).toLocaleDateString('en-GB') : ''}
                  </span>
                </div>
                <div className="text-sm text-slate-700">
                  {r.doc_no && (
                    <p>
                      <span className="text-slate-500">Doc No:</span> {r.doc_no}
                    </p>
                  )}
                  <p>
                    <span className="text-slate-500">Parts listed:</span> {itemRowCount} item
                    {itemRowCount === 1 ? '' : 's'}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-2 gap-2 self-start"
                  onClick={() => setViewingReport(r)}
                >
                  View / Download
                </Button>
              </Card>
            )
          })}
        </div>
      )}

      {/* New BOM HG File modal */}
      {showNewModal && (
        <NewBomHgFileModal
          orderId={orderId}
          onClose={() => setShowNewModal(false)}
          onSaved={() => {
            setShowNewModal(false)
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
                Part List For {viewingReport.item_name || 'Untitled'}
              </h2>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-2"
                  onClick={() => exportBomHgFileToExcel(viewingReport)}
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
              <BomHgFileSheet data={viewingReport} editable={false} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function NewBomHgFileModal({
  orderId,
  onClose,
  onSaved,
}: {
  orderId: string
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState<BomHgFileData>(() => ({
    ...EMPTY_BOM_HG_FILE,
    rows: [{ ...EMPTY_BOM_HG_ITEM_ROW }],
  }))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleFieldChange = (field: keyof Omit<BomHgFileData, 'rows'>, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const handleRowChange = (rowIndex: number, field: keyof BomHgFileRow, value: string) => {
    setForm((prev) => ({
      ...prev,
      rows: prev.rows.map((r, ri) => (ri !== rowIndex ? r : { ...r, [field]: value })),
    }))
  }

  const handleAddItemRow = () => {
    setForm((prev) => ({ ...prev, rows: [...prev.rows, { ...EMPTY_BOM_HG_ITEM_ROW }] }))
  }

  const handleAddSectionRow = () => {
    setForm((prev) => ({ ...prev, rows: [...prev.rows, { ...EMPTY_BOM_HG_SECTION_ROW }] }))
  }

  /** Removes a row. Always leaves at least one empty item row on the sheet. */
  const handleRemoveRow = (rowIndex: number) => {
    setForm((prev) => {
      const rows = prev.rows.filter((_, ri) => ri !== rowIndex)
      return { ...prev, rows: rows.length > 0 ? rows : [{ ...EMPTY_BOM_HG_ITEM_ROW }] }
    })
  }

  const handleSave = async () => {
    setError(null)
    const hasAnyRow = form.rows.some((r) =>
      r.kind === 'section' ? r.label.trim() !== '' : Object.values(r).some((v) => v.trim() !== ''),
    )
    if (!hasAnyRow) {
      setError('Please fill in at least one part row before saving.')
      return
    }
    setSaving(true)
    try {
      const res = await fetch('/api/bom-hg-files', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, orderId }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Failed to save BOM HG File form.')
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
          <h2 className="text-lg font-bold text-slate-900">New BOM HG File</h2>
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
          <BomHgFileSheet
            data={form}
            editable
            onFieldChange={handleFieldChange}
            onRowChange={handleRowChange}
            onAddItemRow={handleAddItemRow}
            onAddSectionRow={handleAddSectionRow}
            onRemoveRow={handleRemoveRow}
          />
        </div>

        <div className="flex gap-2 pt-5 mt-2 border-t">
          <Button onClick={handleSave} disabled={saving} className="gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {saving ? 'Saving...' : 'Save BOM HG File'}
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  )
}
