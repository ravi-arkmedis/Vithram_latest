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
} from 'lucide-react'
import {
  DataSheetFormatSheet,
  EMPTY_DATA_SHEET_FORMAT,
  EMPTY_DATA_SHEET_PUMP_COLUMN,
  type DataSheetFormatData,
  type DataSheetPumpColumn,
} from './production/DataSheetFormatSheet'
import { exportDataSheetFormatToExcel } from './production/exportDataSheetFormat'

interface DataSheetFormatRecord extends DataSheetFormatData {
  id: string
  created_at: string
}

export function DataSheetFormatReports({ orderId }: { orderId: string }) {
  const [reports, setReports] = useState<DataSheetFormatRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [showNewModal, setShowNewModal] = useState(false)
  const [viewingReport, setViewingReport] = useState<DataSheetFormatRecord | null>(null)
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false)
  const printAreaRef = useRef<HTMLDivElement>(null)

  async function handleDownloadPdf() {
    const node = printAreaRef.current
    if (!node || isDownloadingPdf || !viewingReport) return
    setIsDownloadingPdf(true)
    try {
      const { downloadElementAsPdf } = await import('@/lib/download-pdf')
      await downloadElementAsPdf(node, `Data-Sheet-${viewingReport.quote_no || 'Format'}.pdf`)
    } catch (err) {
      console.error('[v0] Failed to generate data sheet PDF:', err)
    } finally {
      setIsDownloadingPdf(false)
    }
  }

  const fetchReports = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await fetch(`/api/data-sheet-formats?orderId=${orderId || 'none'}`)
      const json = await res.json()
      if (!res.ok) {
        setLoadError(json.error || 'Failed to load data sheets.')
        return
      }
      setReports(json.reports ?? [])
    } catch {
      setLoadError('Failed to load data sheets.')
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
          <h1 className="text-3xl font-bold text-slate-900">Data Sheet Format</h1>
          <p className="text-slate-500 mt-2">
            Fill in, save, and download Vithram &quot;Technical Offer &ndash; Data Sheet&quot;
            forms as PDF or Excel.
          </p>
        </div>
        <Button onClick={() => setShowNewModal(true)} className="gap-2 flex-shrink-0">
          <Plus className="w-4 h-4" />
          New Data Sheet
        </Button>
      </div>

      {/* List of saved reports */}
      {loading ? (
        <Card className="p-8 text-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
          Loading data sheets...
        </Card>
      ) : loadError ? (
        <Card className="p-6 bg-red-50 border-red-200 text-red-800 flex items-start gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Couldn&apos;t load data sheets</p>
            <p className="text-sm mt-1">{loadError}</p>
          </div>
        </Card>
      ) : reports.length === 0 ? (
        <Card className="p-10 text-center">
          <FileText className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="font-semibold text-slate-700">No data sheets yet</p>
          <p className="text-sm text-slate-500 mt-1">
            Click &quot;New Data Sheet&quot; to fill out and save the first one.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {reports.map((r) => (
            <Card key={r.id} className="p-5 flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <span className="font-bold text-slate-900">{r.customer_name || 'Data Sheet'}</span>
                <span className="text-xs text-slate-500 flex-shrink-0">
                  {r.created_at ? new Date(r.created_at).toLocaleDateString('en-GB') : ''}
                </span>
              </div>
              <div className="text-sm text-slate-700">
                {r.quote_no && (
                  <p>
                    <span className="text-slate-500">Quote No:</span> {r.quote_no}
                  </p>
                )}
                {r.kind_attn && (
                  <p>
                    <span className="text-slate-500">Attn:</span> {r.kind_attn}
                  </p>
                )}
                <p>
                  <span className="text-slate-500">Pumps:</span> {r.pumps?.length ?? 0}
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
          ))}
        </div>
      )}

      {/* New data sheet modal */}
      {showNewModal && (
        <NewDataSheetFormatModal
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
                Data Sheet {viewingReport.quote_no ? `— ${viewingReport.quote_no}` : ''}
              </h2>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-2"
                  onClick={() => exportDataSheetFormatToExcel(viewingReport)}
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
              <DataSheetFormatSheet data={viewingReport} editable={false} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function NewDataSheetFormatModal({
  orderId,
  onClose,
  onSaved,
}: {
  orderId: string
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState<DataSheetFormatData>(() => ({
    ...EMPTY_DATA_SHEET_FORMAT,
    pumps: [{ ...EMPTY_DATA_SHEET_PUMP_COLUMN }],
  }))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleFieldChange = (field: keyof Omit<DataSheetFormatData, 'pumps'>, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const handlePumpChange = (pumpIndex: number, field: keyof DataSheetPumpColumn, value: string) => {
    setForm((prev) => ({
      ...prev,
      pumps: prev.pumps.map((p, pi) => (pi !== pumpIndex ? p : { ...p, [field]: value })),
    }))
  }

  const handleAddPump = () => {
    setForm((prev) => ({ ...prev, pumps: [...prev.pumps, { ...EMPTY_DATA_SHEET_PUMP_COLUMN }] }))
  }

  /** Removes a pump column. Always leaves at least one column on the sheet. */
  const handleRemovePump = (pumpIndex: number) => {
    setForm((prev) => {
      const pumps = prev.pumps.filter((_, pi) => pi !== pumpIndex)
      return { ...prev, pumps: pumps.length > 0 ? pumps : [{ ...EMPTY_DATA_SHEET_PUMP_COLUMN }] }
    })
  }

  const handleSave = async () => {
    setError(null)
    const hasAnyPump = form.pumps.some((p) => Object.values(p).some((v) => v.trim() !== ''))
    if (!hasAnyPump) {
      setError('Please fill in at least one pump column before saving.')
      return
    }
    setSaving(true)
    try {
      const res = await fetch('/api/data-sheet-formats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, orderId }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Failed to save data sheet.')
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
          <h2 className="text-lg font-bold text-slate-900">New Data Sheet</h2>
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
          <DataSheetFormatSheet
            data={form}
            editable
            onFieldChange={handleFieldChange}
            onPumpChange={handlePumpChange}
            onAddPump={handleAddPump}
            onRemovePump={handleRemovePump}
          />
        </div>

        <div className="flex gap-2 pt-5 mt-2 border-t">
          <Button onClick={handleSave} disabled={saving} className="gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {saving ? 'Saving...' : 'Save Data Sheet'}
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  )
}
