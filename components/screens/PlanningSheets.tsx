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
  FileSpreadsheet,
  ClipboardList,
} from 'lucide-react'
import {
  PlanningSheetSheet,
  EMPTY_PLANNING_SHEET,
  EMPTY_PLANNING_ITEM_ROW,
  EMPTY_OUTSOURCING_ROW,
  EMPTY_REWORK_ROW,
  type PlanningSheetData,
  type PlanningRowSection,
} from './planning/PlanningSheetSheet'
import { exportPlanningSheetToExcel } from './planning/exportPlanningSheet'

interface PlanningSheetRecord extends PlanningSheetData {
  id: string
  created_at: string
}

const EMPTY_ROW_BY_SECTION: Record<PlanningRowSection, Record<string, string>> = {
  items: EMPTY_PLANNING_ITEM_ROW as unknown as Record<string, string>,
  packing_rows: EMPTY_PLANNING_ITEM_ROW as unknown as Record<string, string>,
  outsourcing_rows: EMPTY_OUTSOURCING_ROW as unknown as Record<string, string>,
  rework_rows: EMPTY_REWORK_ROW as unknown as Record<string, string>,
}

export function PlanningSheets({ orderId }: { orderId: string }) {
  const [sheets, setSheets] = useState<PlanningSheetRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [showNewModal, setShowNewModal] = useState(false)
  const [viewingSheet, setViewingSheet] = useState<PlanningSheetRecord | null>(null)
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false)
  const printAreaRef = useRef<HTMLDivElement>(null)

  async function handleDownloadPdf() {
    const node = printAreaRef.current
    if (!node || isDownloadingPdf || !viewingSheet) return
    setIsDownloadingPdf(true)
    try {
      const { downloadElementAsPdf } = await import('@/lib/download-pdf')
      await downloadElementAsPdf(node, `Planning-Sheet-${viewingSheet.title || 'Report'}.pdf`)
    } catch (err) {
      console.error('[v0] Failed to generate planning sheet PDF:', err)
    } finally {
      setIsDownloadingPdf(false)
    }
  }

  const fetchSheets = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await fetch(`/api/planning-sheets?orderId=${orderId || 'none'}`)
      const json = await res.json()
      if (!res.ok) {
        setLoadError(json.error || 'Failed to load planning sheets.')
        return
      }
      setSheets(json.sheets ?? [])
    } catch {
      setLoadError('Failed to load planning sheets.')
    } finally {
      setLoading(false)
    }
  }, [orderId])

  useEffect(() => {
    fetchSheets()
  }, [fetchSheets])

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">PLN-R-01 Planning Sheet</h1>
          <p className="text-slate-500 mt-2">
            Fill in, save, and download Vithram &quot;Planning Sheet&quot; (Doc No: PLN/R/01) forms as
            PDF or Excel.
          </p>
        </div>
        <Button onClick={() => setShowNewModal(true)} className="gap-2 flex-shrink-0">
          <Plus className="w-4 h-4" />
          New Planning Sheet
        </Button>
      </div>

      {/* List of saved sheets */}
      {loading ? (
        <Card className="p-8 text-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
          Loading planning sheets...
        </Card>
      ) : loadError ? (
        <Card className="p-6 bg-red-50 border-red-200 text-red-800 flex items-start gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Couldn&apos;t load planning sheets</p>
            <p className="text-sm mt-1">{loadError}</p>
          </div>
        </Card>
      ) : sheets.length === 0 ? (
        <Card className="p-10 text-center">
          <ClipboardList className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="font-semibold text-slate-700">No planning sheets yet</p>
          <p className="text-sm text-slate-500 mt-1">
            Click &quot;New Planning Sheet&quot; to fill out and save the first one.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {sheets.map((s) => (
            <Card key={s.id} className="p-5 flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <span className="font-bold text-slate-900 uppercase">{s.title}</span>
                <span className="text-xs text-slate-500 flex-shrink-0">
                  {s.created_at ? new Date(s.created_at).toLocaleDateString('en-GB') : ''}
                </span>
              </div>
              <div className="text-sm text-slate-700">
                <p>
                  <span className="text-slate-500">Doc No:</span> {s.doc_no} &nbsp;
                  <span className="text-slate-500">No:</span> {s.sheet_no || '—'}
                </p>
                <p>
                  <span className="text-slate-500">Customer:</span> {s.customer_name || '—'}
                </p>
                <p>
                  <span className="text-slate-500">Items:</span> {s.items?.length ?? 0} row
                  {s.items?.length === 1 ? '' : 's'}
                </p>
                <p>
                  <span className="text-slate-500">Prepared by:</span> {s.prepared_by_1 || '—'}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="mt-2 gap-2 self-start"
                onClick={() => setViewingSheet(s)}
              >
                View / Download
              </Button>
            </Card>
          ))}
        </div>
      )}

      {/* New planning sheet modal */}
      {showNewModal && (
        <NewPlanningSheetModal
          orderId={orderId}
          onClose={() => setShowNewModal(false)}
          onSaved={() => {
            setShowNewModal(false)
            fetchSheets()
          }}
        />
      )}

      {/* View / print / export modal */}
      {viewingSheet && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-8"
          onClick={(e) => {
            if (e.target === e.currentTarget) setViewingSheet(null)
          }}
          data-print-root
        >
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl mx-4 relative p-6">
            <div className="flex items-center justify-between mb-4 print:hidden">
              <h2 className="text-lg font-bold text-slate-900">
                Planning Sheet — {viewingSheet.title}
              </h2>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-2"
                  onClick={() => exportPlanningSheetToExcel(viewingSheet)}
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  Download Excel
                </Button>
                <Button size="sm" className="gap-2" onClick={handleDownloadPdf} disabled={isDownloadingPdf}>
                  {isDownloadingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
                  {isDownloadingPdf ? 'Downloading...' : 'Download PDF'}
                </Button>
                <button
                  onClick={() => setViewingSheet(null)}
                  className="w-9 h-9 flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  <X className="w-5 h-5 text-slate-600" />
                </button>
              </div>
            </div>
            <div data-print-area ref={printAreaRef} className="overflow-x-auto">
              <PlanningSheetSheet data={viewingSheet} editable={false} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function NewPlanningSheetModal({
  orderId,
  onClose,
  onSaved,
}: {
  orderId: string
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState<PlanningSheetData>(() => ({ ...EMPTY_PLANNING_SHEET }))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleFieldChange = <K extends keyof PlanningSheetData>(field: K, value: PlanningSheetData[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const handleRowChange = (section: PlanningRowSection, index: number, field: string, value: string) => {
    setForm((prev) => ({
      ...prev,
      [section]: (prev[section] as unknown as Array<Record<string, string>>).map((r, ri) =>
        ri !== index ? r : { ...r, [field]: value },
      ),
    }))
  }

  // Every added row is appended to the end, so its S.No (index + 1) is
  // always one more than the row before it.
  const handleAddRow = (section: PlanningRowSection) => {
    setForm((prev) => ({
      ...prev,
      [section]: [
        ...(prev[section] as unknown as Array<Record<string, string>>),
        { ...EMPTY_ROW_BY_SECTION[section] },
      ],
    }))
  }

  /** Removes a row. Always leaves at least one empty row on the sheet. */
  const handleRemoveRow = (section: PlanningRowSection, index: number) => {
    setForm((prev) => {
      const rows = (prev[section] as unknown as Array<Record<string, string>>).filter(
        (_, ri) => ri !== index,
      )
      return {
        ...prev,
        [section]: rows.length > 0 ? rows : [{ ...EMPTY_ROW_BY_SECTION[section] }],
      }
    })
  }

  const handleSave = async () => {
    setError(null)
    if (!form.title.trim()) {
      setError('Please enter a title for the planning sheet (e.g. "VMV S22 B-TYPE").')
      return
    }
    setSaving(true)
    try {
      const res = await fetch('/api/planning-sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, orderId }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Failed to save planning sheet.')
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
          <h2 className="text-lg font-bold text-slate-900">New Planning Sheet</h2>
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
          <PlanningSheetSheet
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
            {saving ? 'Saving...' : 'Save Planning Sheet'}
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  )
}
