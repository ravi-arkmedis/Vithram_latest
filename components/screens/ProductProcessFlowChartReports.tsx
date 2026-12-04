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
  Workflow,
  FileSpreadsheet,
} from 'lucide-react'
import {
  ProductProcessFlowChartSheet,
  EMPTY_PRODUCT_PROCESS_FLOW_CHART,
  EMPTY_PROCESS_FLOW_STEP,
  type ProductProcessFlowChartData,
  type ProcessFlowStep,
} from './production/ProductProcessFlowChartSheet'
import { exportProductProcessFlowChartToExcel } from './production/exportProductProcessFlowChart'

interface ProductProcessFlowChartRecord extends ProductProcessFlowChartData {
  id: string
  created_at: string
}

export function ProductProcessFlowChartReports({ orderId }: { orderId: string }) {
  const [reports, setReports] = useState<ProductProcessFlowChartRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [showNewModal, setShowNewModal] = useState(false)
  const [viewingReport, setViewingReport] = useState<ProductProcessFlowChartRecord | null>(null)

  const fetchReports = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await fetch(`/api/product-process-flow-charts?orderId=${orderId || 'none'}`)
      const json = await res.json()
      if (!res.ok) {
        setLoadError(json.error || 'Failed to load process flow charts.')
        return
      }
      setReports(json.reports ?? [])
    } catch {
      setLoadError('Failed to load process flow charts.')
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
          <h1 className="text-3xl font-bold text-slate-900">DES-D-05 Product Process Flow Chart</h1>
          <p className="text-slate-500 mt-2">
            Fill in, save, and download Vithram &quot;Product Process Flow Chart&quot; (Doc No: DES/D/05)
            forms as PDF or Excel.
          </p>
        </div>
        <Button onClick={() => setShowNewModal(true)} className="gap-2 flex-shrink-0">
          <Plus className="w-4 h-4" />
          New Process Flow Chart
        </Button>
      </div>

      {/* List of saved reports */}
      {loading ? (
        <Card className="p-8 text-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
          Loading process flow charts...
        </Card>
      ) : loadError ? (
        <Card className="p-6 bg-red-50 border-red-200 text-red-800 flex items-start gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Couldn&apos;t load process flow charts</p>
            <p className="text-sm mt-1">{loadError}</p>
          </div>
        </Card>
      ) : reports.length === 0 ? (
        <Card className="p-10 text-center">
          <Workflow className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="font-semibold text-slate-700">No process flow charts yet</p>
          <p className="text-sm text-slate-500 mt-1">
            Click &quot;New Process Flow Chart&quot; to fill out and save the first one.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {reports.map((r) => (
            <Card key={r.id} className="p-5 flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <span className="font-bold text-slate-900">{r.item_name || r.title || 'Process Flow Chart'}</span>
                <span className="text-xs text-slate-500 flex-shrink-0">
                  {r.created_at ? new Date(r.created_at).toLocaleDateString('en-GB') : ''}
                </span>
              </div>
              <div className="text-sm text-slate-700">
                <p>
                  <span className="text-slate-500">Doc No:</span> {r.doc_no} &nbsp;
                  <span className="text-slate-500">Rev:</span> {r.rev_no}
                </p>
                {r.item_no && (
                  <p>
                    <span className="text-slate-500">Item No:</span> {r.item_no}
                  </p>
                )}
                <p>
                  <span className="text-slate-500">Process steps:</span> {r.steps?.length ?? 0} step
                  {r.steps?.length === 1 ? '' : 's'}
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

      {/* New process flow chart modal */}
      {showNewModal && (
        <NewProductProcessFlowChartModal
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
                Process Flow Chart {viewingReport.item_name ? `— ${viewingReport.item_name}` : ''}
              </h2>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-2"
                  onClick={() => exportProductProcessFlowChartToExcel(viewingReport)}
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
              <ProductProcessFlowChartSheet data={viewingReport} editable={false} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function NewProductProcessFlowChartModal({
  orderId,
  onClose,
  onSaved,
}: {
  orderId: string
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState<ProductProcessFlowChartData>(() => ({
    ...EMPTY_PRODUCT_PROCESS_FLOW_CHART,
    steps: [{ ...EMPTY_PROCESS_FLOW_STEP }],
  }))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleFieldChange = (
    field: keyof Omit<ProductProcessFlowChartData, 'steps'>,
    value: string,
  ) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const handleStepChange = (stepIndex: number, field: keyof ProcessFlowStep, value: string) => {
    setForm((prev) => ({
      ...prev,
      steps: prev.steps.map((s, si) => (si !== stepIndex ? s : { ...s, [field]: value })),
    }))
  }

  const handleAddStep = () => {
    setForm((prev) => ({ ...prev, steps: [...prev.steps, { ...EMPTY_PROCESS_FLOW_STEP }] }))
  }

  /** Removes a step. Always leaves at least one empty step on the chart. */
  const handleRemoveStep = (stepIndex: number) => {
    setForm((prev) => {
      const steps = prev.steps.filter((_, si) => si !== stepIndex)
      return { ...prev, steps: steps.length > 0 ? steps : [{ ...EMPTY_PROCESS_FLOW_STEP }] }
    })
  }

  const handleSave = async () => {
    setError(null)
    const hasAnyStep = form.steps.some((s) => Object.values(s).some((v) => v.trim() !== ''))
    if (!hasAnyStep) {
      setError('Please fill in at least one process step before saving.')
      return
    }
    setSaving(true)
    try {
      const res = await fetch('/api/product-process-flow-charts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, orderId }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Failed to save process flow chart.')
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
          <h2 className="text-lg font-bold text-slate-900">New Product Process Flow Chart</h2>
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
          <ProductProcessFlowChartSheet
            data={form}
            editable
            onFieldChange={handleFieldChange}
            onStepChange={handleStepChange}
            onAddStep={handleAddStep}
            onRemoveStep={handleRemoveStep}
          />
        </div>

        <div className="flex gap-2 pt-5 mt-2 border-t">
          <Button onClick={handleSave} disabled={saving} className="gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {saving ? 'Saving...' : 'Save Process Flow Chart'}
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  )
}
