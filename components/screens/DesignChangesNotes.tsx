'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Plus, X, Printer, AlertCircle, Loader2, FileStack } from 'lucide-react'
import {
  EcnSheet,
  EMPTY_ECN,
  EMPTY_DECISION_ROW,
  EMPTY_ACTION_PLAN_ROW,
  type EcnData,
  type EcnDecisionRow,
  type EcnActionPlanRow,
} from './ecn/EcnSheet'

interface EcnRecord extends EcnData {
  id: string
  created_at: string
}

function generateEcnNo() {
  const now = new Date()
  const yy = String(now.getFullYear()).slice(2)
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const rand = String(Math.floor(Math.random() * 900) + 100)
  return `ECN-${yy}${mm}-${rand}`
}

function todayISO() {
  return new Date().toISOString().split('T')[0]
}

export function DesignChangesNotes() {
  const [reports, setReports] = useState<EcnRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [showNewModal, setShowNewModal] = useState(false)
  const [viewingReport, setViewingReport] = useState<EcnRecord | null>(null)
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false)
  const printAreaRef = React.useRef<HTMLDivElement>(null)

  const fetchReports = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await fetch('/api/ecn')
      const json = await res.json()
      if (!res.ok) {
        setLoadError(json.error || 'Failed to load ECNs.')
        return
      }
      setReports(json.reports ?? [])
    } catch {
      setLoadError('Failed to load ECNs.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchReports()
  }, [fetchReports])

  const handlePrint = async () => {
    const node = printAreaRef.current
    if (!node || isDownloadingPdf || !viewingReport) return
    setIsDownloadingPdf(true)
    try {
      const { downloadElementAsPdf } = await import('@/lib/download-pdf')
      await downloadElementAsPdf(node, `ECN-${viewingReport.ecn_no}.pdf`)
    } catch (err) {
      console.error('[v0] Failed to generate ECN PDF:', err)
    } finally {
      setIsDownloadingPdf(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Engineering Change Notes</h1>
          <p className="text-slate-500 mt-2">
            Create, save, and download Vithram Design &amp; Development Changes Note (ECN) forms.
          </p>
        </div>
        <Button onClick={() => setShowNewModal(true)} className="gap-2 flex-shrink-0">
          <Plus className="w-4 h-4" />
          New ECN
        </Button>
      </div>

      {/* List */}
      {loading ? (
        <Card className="p-8 text-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
          Loading ECNs...
        </Card>
      ) : loadError ? (
        <Card className="p-6 bg-red-50 border-red-200 text-red-800 flex items-start gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Couldn&apos;t load ECNs</p>
            <p className="text-sm mt-1">{loadError}</p>
          </div>
        </Card>
      ) : reports.length === 0 ? (
        <Card className="p-10 text-center">
          <FileStack className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="font-semibold text-slate-700">No ECNs yet</p>
          <p className="text-sm text-slate-500 mt-1">
            Click &quot;New ECN&quot; to fill out and save the first one.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {reports.map((r) => (
            <Card key={r.id} className="p-5 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">{r.ecn_no}</span>
                <span className="text-xs text-slate-500">
                  {r.ecn_date ? new Date(r.ecn_date).toLocaleDateString('en-GB') : ''}
                </span>
              </div>
              <div className="text-sm text-slate-700">
                <p><span className="text-slate-500">Customer:</span> {r.customer_name || '—'}</p>
                <p><span className="text-slate-500">Project:</span> {r.project_description || '—'}</p>
              </div>
              <p className="text-sm text-slate-600 line-clamp-2">
                {r.reason_drawing_modification || 'No modification details recorded.'}
              </p>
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

      {/* New ECN modal */}
      {showNewModal && (
        <NewEcnModal
          onClose={() => setShowNewModal(false)}
          onSaved={() => {
            setShowNewModal(false)
            fetchReports()
          }}
        />
      )}

      {/* View / print modal */}
      {viewingReport && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-8"
          onClick={(e) => { if (e.target === e.currentTarget) setViewingReport(null) }}
          data-print-root
        >
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl mx-4 relative p-6">
            <div className="flex items-center justify-between mb-4 print:hidden">
              <h2 className="text-lg font-bold text-slate-900">ECN — {viewingReport.ecn_no}</h2>
              <div className="flex items-center gap-2">
                <Button size="sm" className="gap-2" onClick={handlePrint} disabled={isDownloadingPdf}>
                  {isDownloadingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
                  {isDownloadingPdf ? 'Generating PDF...' : 'Download PDF'}
                </Button>
                <button
                  onClick={() => setViewingReport(null)}
                  className="w-9 h-9 flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  <X className="w-5 h-5 text-slate-600" />
                </button>
              </div>
            </div>
            <div ref={printAreaRef} data-print-area className="overflow-x-auto bg-white">
              <EcnSheet data={viewingReport} editable={false} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function NewEcnModal({
  onClose,
  onSaved,
}: {
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState<EcnData>({
    ...EMPTY_ECN,
    ecn_no: generateEcnNo(),
    ecn_date: todayISO(),
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleChange = (field: Exclude<keyof EcnData, 'decision_rows' | 'action_plan_rows'>, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const handleDecisionRowChange = (index: number, field: keyof EcnDecisionRow, value: string) => {
    setForm((prev) => ({
      ...prev,
      decision_rows: prev.decision_rows.map((r, i) => (i !== index ? r : { ...r, [field]: value })),
    }))
  }

  const handleAddDecisionRow = () => {
    setForm((prev) => ({ ...prev, decision_rows: [...prev.decision_rows, { ...EMPTY_DECISION_ROW }] }))
  }

  const handleRemoveDecisionRow = (index: number) => {
    setForm((prev) => {
      const rows = prev.decision_rows.filter((_, i) => i !== index)
      return { ...prev, decision_rows: rows.length > 0 ? rows : [{ ...EMPTY_DECISION_ROW }] }
    })
  }

  const handleActionPlanRowChange = (index: number, field: keyof EcnActionPlanRow, value: string) => {
    setForm((prev) => ({
      ...prev,
      action_plan_rows: prev.action_plan_rows.map((r, i) => (i !== index ? r : { ...r, [field]: value })),
    }))
  }

  const handleAddActionPlanRow = () => {
    setForm((prev) => ({ ...prev, action_plan_rows: [...prev.action_plan_rows, { ...EMPTY_ACTION_PLAN_ROW }] }))
  }

  const handleRemoveActionPlanRow = (index: number) => {
    setForm((prev) => {
      const rows = prev.action_plan_rows.filter((_, i) => i !== index)
      return { ...prev, action_plan_rows: rows.length > 0 ? rows : [{ ...EMPTY_ACTION_PLAN_ROW }] }
    })
  }

  const handleSave = async () => {
    setError(null)
    if (!form.customer_name.trim() && !form.reason_drawing_modification.trim()) {
      setError('Please fill in at least the Customer Name and the Reason / Drawing Modification details.')
      return
    }
    setSaving(true)
    try {
      const res = await fetch('/api/ecn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Failed to save ECN.')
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
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl mx-4 relative p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-slate-900">New Engineering Change Note</h2>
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
          <EcnSheet
            data={form}
            editable
            onChange={handleChange}
            onDecisionRowChange={handleDecisionRowChange}
            onAddDecisionRow={handleAddDecisionRow}
            onRemoveDecisionRow={handleRemoveDecisionRow}
            onActionPlanRowChange={handleActionPlanRowChange}
            onAddActionPlanRow={handleAddActionPlanRow}
            onRemoveActionPlanRow={handleRemoveActionPlanRow}
          />
        </div>

        <div className="flex gap-2 pt-5 mt-2 border-t">
          <Button onClick={handleSave} disabled={saving} className="gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {saving ? 'Saving...' : 'Save ECN'}
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  )
}
