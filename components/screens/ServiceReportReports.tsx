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
  ClipboardCheck,
  FileSpreadsheet,
} from 'lucide-react'
import {
  ServiceReportSheet,
  EMPTY_SERVICE_REPORT,
  FEEDBACK_QUESTIONS,
  calcFeedbackTotal,
  type ServiceReportData,
} from './production/ServiceReportSheet'
import { exportServiceReportToExcel } from './production/exportServiceReport'

interface ServiceReportRecord extends ServiceReportData {
  id: string
  created_at: string
}

type CheckboxField =
  | 'warranty_under'
  | 'warranty_post'
  | 'nature_complaint'
  | 'nature_service_install'
  | 'nature_amc'
  | 'nature_post_warranty'

export function ServiceReportReports({ orderId }: { orderId: string }) {
  const [reports, setReports] = useState<ServiceReportRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [showNewModal, setShowNewModal] = useState(false)
  const [viewingReport, setViewingReport] = useState<ServiceReportRecord | null>(null)

  const fetchReports = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await fetch(`/api/service-reports?orderId=${orderId || 'none'}`)
      const json = await res.json()
      if (!res.ok) {
        setLoadError(json.error || 'Failed to load service reports.')
        return
      }
      setReports(json.reports ?? [])
    } catch {
      setLoadError('Failed to load service reports.')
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
          <h1 className="text-3xl font-bold text-slate-900">SER-R-02 Service Report</h1>
          <p className="text-slate-500 mt-2">
            Fill in, save, and download Vithram &quot;Service Report&quot; (Doc No: SER/R/02) forms as
            PDF or Excel.
          </p>
        </div>
        <Button onClick={() => setShowNewModal(true)} className="gap-2 flex-shrink-0">
          <Plus className="w-4 h-4" />
          New Service Report
        </Button>
      </div>

      {/* List of saved reports */}
      {loading ? (
        <Card className="p-8 text-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
          Loading service reports...
        </Card>
      ) : loadError ? (
        <Card className="p-6 bg-red-50 border-red-200 text-red-800 flex items-start gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Couldn&apos;t load service reports</p>
            <p className="text-sm mt-1">{loadError}</p>
          </div>
        </Card>
      ) : reports.length === 0 ? (
        <Card className="p-10 text-center">
          <ClipboardCheck className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="font-semibold text-slate-700">No service reports yet</p>
          <p className="text-sm text-slate-500 mt-1">
            Click &quot;New Service Report&quot; to fill out and save the first one.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {reports.map((r) => (
            <Card key={r.id} className="p-5 flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <span className="font-bold text-slate-900">
                  {r.report_no || 'Service Report'}
                </span>
                <span className="text-xs text-slate-500 flex-shrink-0">
                  {r.created_at ? new Date(r.created_at).toLocaleDateString('en-GB') : ''}
                </span>
              </div>
              <div className="text-sm text-slate-700 space-y-0.5">
                <p className="truncate">
                  <span className="text-slate-500">Customer:</span>{' '}
                  {r.customer_name_address?.split('\n')[0] || '—'}
                </p>
                <p>
                  <span className="text-slate-500">Product:</span> {r.product || '—'}
                </p>
                <p>
                  <span className="text-slate-500">Feedback:</span>{' '}
                  {r.feedback_total || calcFeedbackTotal(r.feedback_ratings || [])} /25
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

      {/* New service report modal */}
      {showNewModal && (
        <NewServiceReportModal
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
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl mx-4 relative p-6">
            <div className="flex items-center justify-between mb-4 print:hidden">
              <h2 className="text-lg font-bold text-slate-900">
                Service Report {viewingReport.report_no ? `— ${viewingReport.report_no}` : ''}
              </h2>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-2"
                  onClick={() => exportServiceReportToExcel(viewingReport)}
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
            <div data-print-area className="overflow-x-auto flex justify-center">
              <ServiceReportSheet data={viewingReport} editable={false} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function NewServiceReportModal({
  orderId,
  onClose,
  onSaved,
}: {
  orderId: string
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState<ServiceReportData>(() => ({
    ...EMPTY_SERVICE_REPORT,
    feedback_ratings: FEEDBACK_QUESTIONS.map((q) => ({ question: q, rating: '' })),
  }))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleFieldChange = (field: string, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const handleCheckboxChange = (field: CheckboxField, value: boolean) => {
    setForm((prev) => {
      // Warranty checkboxes are mutually exclusive on the paper form.
      if (field === 'warranty_under' && value) return { ...prev, warranty_under: true, warranty_post: false }
      if (field === 'warranty_post' && value) return { ...prev, warranty_post: true, warranty_under: false }
      return { ...prev, [field]: value }
    })
  }

  const handleRatingChange = (index: number, rating: string) => {
    setForm((prev) => ({
      ...prev,
      feedback_ratings: prev.feedback_ratings.map((r, ri) => (ri !== index ? r : { ...r, rating })),
    }))
  }

  const handleSave = async () => {
    setError(null)
    setSaving(true)
    try {
      const total = calcFeedbackTotal(form.feedback_ratings)
      const res = await fetch('/api/service-reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, feedback_total: String(total), orderId }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Failed to save service report.')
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
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl mx-4 relative p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-slate-900">New Service Report</h2>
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

        <div className="overflow-x-auto flex justify-center">
          <ServiceReportSheet
            data={form}
            editable
            onFieldChange={handleFieldChange}
            onCheckboxChange={handleCheckboxChange}
            onRatingChange={handleRatingChange}
          />
        </div>

        <div className="flex gap-2 pt-5 mt-2 border-t">
          <Button onClick={handleSave} disabled={saving} className="gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {saving ? 'Saving...' : 'Save Service Report'}
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  )
}
