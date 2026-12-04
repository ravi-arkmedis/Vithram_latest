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
  CalendarRange,
  FileSpreadsheet,
} from 'lucide-react'
import {
  DesignDevelopmentPlanningSheet,
  EMPTY_DESIGN_DEVELOPMENT_PLANNING,
  makeEmptyDesignPlanningActivityRow,
  type DesignDevelopmentPlanningData,
} from './production/DesignDevelopmentPlanningSheet'
import { exportDesignDevelopmentPlanningToExcel } from './production/exportDesignDevelopmentPlanning'

interface DesignDevelopmentPlanningRecord extends DesignDevelopmentPlanningData {
  id: string
  created_at: string
}

export function DesignDevelopmentPlanningReports({ orderId }: { orderId: string }) {
  const [reports, setReports] = useState<DesignDevelopmentPlanningRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [showNewModal, setShowNewModal] = useState(false)
  const [viewingReport, setViewingReport] = useState<DesignDevelopmentPlanningRecord | null>(null)

  const fetchReports = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await fetch(`/api/design-development-planning?orderId=${orderId || 'none'}`)
      const json = await res.json()
      if (!res.ok) {
        setLoadError(json.error || 'Failed to load design & development planning sheets.')
        return
      }
      setReports(json.reports ?? [])
    } catch {
      setLoadError('Failed to load design & development planning sheets.')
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
          <h1 className="text-3xl font-bold text-slate-900">DES-R-02R Design &amp; Development Planning</h1>
          <p className="text-slate-500 mt-2">
            Fill in, save, and download Vithram &quot;Design &amp; Development Planning&quot; (Doc No:
            DES/R/02) forms as PDF or Excel.
          </p>
        </div>
        <Button onClick={() => setShowNewModal(true)} className="gap-2 flex-shrink-0">
          <Plus className="w-4 h-4" />
          New Planning Sheet
        </Button>
      </div>

      {/* List of saved reports */}
      {loading ? (
        <Card className="p-8 text-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
          Loading design &amp; development planning sheets...
        </Card>
      ) : loadError ? (
        <Card className="p-6 bg-red-50 border-red-200 text-red-800 flex items-start gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Couldn&apos;t load design &amp; development planning sheets</p>
            <p className="text-sm mt-1">{loadError}</p>
          </div>
        </Card>
      ) : reports.length === 0 ? (
        <Card className="p-10 text-center">
          <CalendarRange className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="font-semibold text-slate-700">No planning sheets yet</p>
          <p className="text-sm text-slate-500 mt-1">
            Click &quot;New Planning Sheet&quot; to fill out and save the first one.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {reports.map((r) => (
            <Card key={r.id} className="p-5 flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <span className="font-bold text-slate-900 uppercase">
                  {r.title || r.project_no || 'Design & Development Planning'}
                </span>
                <span className="text-xs text-slate-500 flex-shrink-0">
                  {r.created_at ? new Date(r.created_at).toLocaleDateString('en-GB') : ''}
                </span>
              </div>
              <div className="text-sm text-slate-700">
                <p>
                  <span className="text-slate-500">Doc No:</span> {r.doc_no} &nbsp;
                  <span className="text-slate-500">Rev:</span> {r.rev_no}
                </p>
                {r.customer_name && (
                  <p>
                    <span className="text-slate-500">Customer:</span> {r.customer_name}
                  </p>
                )}
                <p>
                  <span className="text-slate-500">Activities:</span> {r.rows?.length ?? 0}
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

      {/* New planning sheet modal */}
      {showNewModal && (
        <NewDesignDevelopmentPlanningModal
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
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-[95vw] mx-4 relative p-6">
            <div className="flex items-center justify-between mb-4 print:hidden">
              <h2 className="text-lg font-bold text-slate-900">
                Design &amp; Development Planning {viewingReport.title ? `— ${viewingReport.title}` : ''}
              </h2>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-2"
                  onClick={() => exportDesignDevelopmentPlanningToExcel(viewingReport)}
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  Download Excel
                </Button>
                <Button size="sm" className="gap-2" onClick={() => window.print()}>
                  <Printer className="w-4 h-4" />
                  Print / Download PDF
                </Button>
                <button
                  onClick={() => setViewingReport(null)}
                  className="w-9 h-9 flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  <X className="w-5 h-5 text-slate-600" />
                </button>
              </div>
            </div>
            <div data-print-area className="overflow-x-auto">
              <DesignDevelopmentPlanningSheet data={viewingReport} editable={false} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function NewDesignDevelopmentPlanningModal({
  orderId,
  onClose,
  onSaved,
}: {
  orderId: string
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState<DesignDevelopmentPlanningData>(() => ({
    ...EMPTY_DESIGN_DEVELOPMENT_PLANNING,
    rows: [makeEmptyDesignPlanningActivityRow()],
  }))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleFieldChange = (
    field: keyof Omit<DesignDevelopmentPlanningData, 'rows'>,
    value: string,
  ) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const handleRowFieldChange = (rowIndex: number, field: 'activity' | 'resp', value: string) => {
    setForm((prev) => ({
      ...prev,
      rows: prev.rows.map((r, ri) => (ri !== rowIndex ? r : { ...r, [field]: value })),
    }))
  }

  const handleWeekToggle = (rowIndex: number, weekKey: string, type: 'plan' | 'act') => {
    setForm((prev) => ({
      ...prev,
      rows: prev.rows.map((r, ri) => {
        if (ri !== rowIndex) return r
        const current = r.weeks[weekKey] ?? { plan: false, act: false }
        return { ...r, weeks: { ...r.weeks, [weekKey]: { ...current, [type]: !current[type] } } }
      }),
    }))
  }

  const handleAddRow = () => {
    setForm((prev) => ({ ...prev, rows: [...prev.rows, makeEmptyDesignPlanningActivityRow()] }))
  }

  /** Removes an activity. Always leaves at least one empty activity on the sheet. */
  const handleRemoveRow = (rowIndex: number) => {
    setForm((prev) => {
      const rows = prev.rows.filter((_, ri) => ri !== rowIndex)
      return { ...prev, rows: rows.length > 0 ? rows : [makeEmptyDesignPlanningActivityRow()] }
    })
  }

  const handleSave = async () => {
    setError(null)
    const hasAnyActivity = form.rows.some((r) => r.activity.trim() !== '')
    if (!hasAnyActivity) {
      setError('Please enter at least one activity before saving.')
      return
    }
    setSaving(true)
    try {
      const res = await fetch('/api/design-development-planning', {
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
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-[95vw] mx-4 relative p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-slate-900">New Design &amp; Development Planning</h2>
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
          <DesignDevelopmentPlanningSheet
            data={form}
            editable
            onFieldChange={handleFieldChange}
            onRowFieldChange={handleRowFieldChange}
            onWeekToggle={handleWeekToggle}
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
