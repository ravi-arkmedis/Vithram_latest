'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  Plus,
  X,
  Printer,
  AlertCircle,
  Loader2,
  Rows3,
  FileSpreadsheet,
} from 'lucide-react'
import {
  DrawingListSheet,
  EMPTY_DRAWING_LIST,
  EMPTY_DRAWING_ROW,
  type DrawingListData,
  type DrawingRow,
} from './drawings/DrawingListSheet'
import { exportDrawingListToExcel } from './drawings/exportDrawingList'

interface DrawingListRecord extends DrawingListData {
  id: string
  created_at: string
}

function countRows(data: DrawingListData) {
  return data.rows.length
}

export function DrawingLists() {
  const [lists, setLists] = useState<DrawingListRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [showNewModal, setShowNewModal] = useState(false)
  const [viewingList, setViewingList] = useState<DrawingListRecord | null>(null)
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false)
  const printAreaRef = React.useRef<HTMLDivElement>(null)

  const handlePrint = async () => {
    const node = printAreaRef.current
    if (!node || isDownloadingPdf || !viewingList) return
    setIsDownloadingPdf(true)
    try {
      const { downloadElementAsPdf } = await import('@/lib/download-pdf')
      await downloadElementAsPdf(node, `Drawing-List-${viewingList.title}.pdf`)
    } catch (err) {
      console.error('[v0] Failed to generate drawing list PDF:', err)
    } finally {
      setIsDownloadingPdf(false)
    }
  }

  const fetchLists = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await fetch('/api/drawing-lists')
      const json = await res.json()
      if (!res.ok) {
        setLoadError(json.error || 'Failed to load drawing lists.')
        return
      }
      setLists(json.lists ?? [])
    } catch {
      setLoadError('Failed to load drawing lists.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchLists()
  }, [fetchLists])

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">List of Drawings</h1>
          <p className="text-slate-500 mt-2">
            Create, save, and download Vithram &quot;List of Drawings&quot; sheets as PDF or Excel.
          </p>
        </div>
        <Button onClick={() => setShowNewModal(true)} className="gap-2 flex-shrink-0">
          <Plus className="w-4 h-4" />
          New Drawing List
        </Button>
      </div>

      {/* List of saved forms */}
      {loading ? (
        <Card className="p-8 text-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
          Loading drawing lists...
        </Card>
      ) : loadError ? (
        <Card className="p-6 bg-red-50 border-red-200 text-red-800 flex items-start gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Couldn&apos;t load drawing lists</p>
            <p className="text-sm mt-1">{loadError}</p>
          </div>
        </Card>
      ) : lists.length === 0 ? (
        <Card className="p-10 text-center">
          <Rows3 className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="font-semibold text-slate-700">No drawing lists yet</p>
          <p className="text-sm text-slate-500 mt-1">
            Click &quot;New Drawing List&quot; to fill out and save the first one.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {lists.map((l) => (
            <Card key={l.id} className="p-5 flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <span className="font-bold text-slate-900 uppercase">{l.title}</span>
                <span className="text-xs text-slate-500 flex-shrink-0">
                  {l.created_at ? new Date(l.created_at).toLocaleDateString('en-GB') : ''}
                </span>
              </div>
              <div className="text-sm text-slate-700">
                <p>
                  <span className="text-slate-500">Doc No:</span> {l.doc_no} &nbsp;
                  <span className="text-slate-500">Rev:</span> {l.rev_no}
                </p>
                <p>
                  <span className="text-slate-500">Drawings:</span> {countRows(l)} row
                  {countRows(l) === 1 ? '' : 's'}
                </p>
                <p>
                  <span className="text-slate-500">Prepared by:</span> {l.prepared_by || '—'}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="mt-2 gap-2 self-start"
                onClick={() => setViewingList(l)}
              >
                View / Download
              </Button>
            </Card>
          ))}
        </div>
      )}

      {/* New drawing list modal */}
      {showNewModal && (
        <NewDrawingListModal
          onClose={() => setShowNewModal(false)}
          onSaved={() => {
            setShowNewModal(false)
            fetchLists()
          }}
        />
      )}

      {/* View / print / export modal */}
      {viewingList && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-8"
          onClick={(e) => {
            if (e.target === e.currentTarget) setViewingList(null)
          }}
          data-print-root
        >
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl mx-4 relative p-6">
            <div className="flex items-center justify-between mb-4 print:hidden">
              <h2 className="text-lg font-bold text-slate-900">
                List of Drawings — {viewingList.title}
              </h2>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-2"
                  onClick={() => exportDrawingListToExcel(viewingList)}
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  Download Excel
                </Button>
                <Button size="sm" className="gap-2" onClick={handlePrint} disabled={isDownloadingPdf}>
                  {isDownloadingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
                  {isDownloadingPdf ? 'Generating PDF...' : 'Download PDF'}
                </Button>
                <button
                  onClick={() => setViewingList(null)}
                  className="w-9 h-9 flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  <X className="w-5 h-5 text-slate-600" />
                </button>
              </div>
            </div>
            <div ref={printAreaRef} data-print-area className="overflow-x-auto bg-white">
              <DrawingListSheet data={viewingList} editable={false} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function NewDrawingListModal({
  onClose,
  onSaved,
}: {
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState<DrawingListData>(() => ({
    ...EMPTY_DRAWING_LIST,
    rows: [{ ...EMPTY_DRAWING_ROW }],
  }))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleFieldChange = (
    field: 'title' | 'prepared_by' | 'approved_by' | 'doc_no' | 'rev_no' | 'rev_date',
    value: string,
  ) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const handleRowChange = (rowIndex: number, field: keyof DrawingRow, value: string) => {
    setForm((prev) => ({
      ...prev,
      rows: prev.rows.map((r, ri) => (ri !== rowIndex ? r : { ...r, [field]: value })),
    }))
  }

  // Every added row is appended to the end, so its S.No (index + 1) is
  // always one more than the row before it.
  const handleAddRow = () => {
    setForm((prev) => ({ ...prev, rows: [...prev.rows, { ...EMPTY_DRAWING_ROW }] }))
  }

  /** Removes a row. Always leaves at least one empty row on the sheet. */
  const handleRemoveRow = (rowIndex: number) => {
    setForm((prev) => {
      const rows = prev.rows.filter((_, ri) => ri !== rowIndex)
      return { ...prev, rows: rows.length > 0 ? rows : [{ ...EMPTY_DRAWING_ROW }] }
    })
  }

  const handleSave = async () => {
    setError(null)
    if (!form.title.trim()) {
      setError('Please enter the drawing list title (e.g. "TWIN SCREW SIZE 2").')
      return
    }
    const hasAnyRow = form.rows.some((r) => Object.values(r).some((v) => v.trim() !== ''))
    if (!hasAnyRow) {
      setError('Please fill in at least one drawing row before saving.')
      return
    }
    setSaving(true)
    try {
      const res = await fetch('/api/drawing-lists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Failed to save drawing list.')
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
          <h2 className="text-lg font-bold text-slate-900">New List of Drawings</h2>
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
          <DrawingListSheet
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
            {saving ? 'Saving...' : 'Save Drawing List'}
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  )
}
