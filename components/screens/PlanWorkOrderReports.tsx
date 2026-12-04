'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  Plus,
  X,
  Download,
  AlertCircle,
  Loader2,
  FileStack,
  Rows3,
  LayoutGrid,
  Pencil,
} from 'lucide-react'
import {
  PlanWorkOrderSheet,
  EMPTY_PLAN_WORK_ORDER,
  formatDMY,
  type PlanWorkOrderData,
} from './production/PlanWorkOrderSheet'

interface PlanWorkOrderRecord extends PlanWorkOrderData {
  id: string
  created_at: string
}

type ViewMode = 'table' | 'reports'

export function PlanWorkOrderReports() {
  const [forms, setForms] = useState<PlanWorkOrderRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<ViewMode>('table')

  const [showFormModal, setShowFormModal] = useState(false)
  const [editingForm, setEditingForm] = useState<PlanWorkOrderRecord | null>(null)
  const [viewingForm, setViewingForm] = useState<PlanWorkOrderRecord | null>(null)
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false)
  const printAreaRef = useRef<HTMLDivElement>(null)

  const fetchForms = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await fetch('/api/work-order-forms')
      const json = await res.json()
      if (!res.ok) {
        setLoadError(json.error || 'Failed to load work order forms.')
        return
      }
      setForms(json.forms ?? [])
    } catch {
      setLoadError('Failed to load work order forms.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchForms()
  }, [fetchForms])

  const handleDownloadPdf = async () => {
    const node = printAreaRef.current
    if (!node || isDownloadingPdf || !viewingForm) return
    setIsDownloadingPdf(true)
    try {
      const { downloadElementAsPdf } = await import('@/lib/download-pdf')
      await downloadElementAsPdf(node, `PLAN-R-02-Work-Order-${viewingForm.work_order_no}.pdf`)
    } catch (err) {
      console.error('[v0] Failed to generate work order PDF:', err)
    } finally {
      setIsDownloadingPdf(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">PLAN-R-02 Work Order</h1>
          <p className="text-slate-500 mt-2">
            Fill in, save, edit, and download Vithram &quot;Work Order&quot; (Doc No: PLN/R/02)
            forms as PDF.
          </p>
        </div>
        <Button
          onClick={() => {
            setEditingForm(null)
            setShowFormModal(true)
          }}
          className="gap-2 flex-shrink-0"
        >
          <Plus className="w-4 h-4" />
          PLAN-R-02 Work Order
        </Button>
      </div>

      {/* View mode toggle */}
      {!loading && !loadError && forms.length > 0 && (
        <div className="inline-flex items-center gap-1 bg-slate-100 rounded-lg p-1">
          <button
            onClick={() => setViewMode('table')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
              viewMode === 'table' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Rows3 className="w-3.5 h-3.5" />
            Table View
          </button>
          <button
            onClick={() => setViewMode('reports')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
              viewMode === 'reports' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            Reports View
          </button>
        </div>
      )}

      {/* List of saved forms */}
      {loading ? (
        <Card className="p-8 text-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
          Loading work order forms...
        </Card>
      ) : loadError ? (
        <Card className="p-6 bg-red-50 border-red-200 text-red-800 flex items-start gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Couldn&apos;t load work order forms</p>
            <p className="text-sm mt-1">{loadError}</p>
          </div>
        </Card>
      ) : forms.length === 0 ? (
        <Card className="p-10 text-center">
          <FileStack className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="font-semibold text-slate-700">No work order forms yet</p>
          <p className="text-sm text-slate-500 mt-1">
            Click &quot;PLAN-R-02 Work Order&quot; to fill out and save the first one.
          </p>
        </Card>
      ) : viewMode === 'table' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500 font-semibold uppercase tracking-wide">
                  <th className="text-left px-4 py-3 whitespace-nowrap">Work Order No</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Date</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Product Description</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Customer Name</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Req. Qty</th>
                  <th className="text-left px-4 py-3 whitespace-nowrap">Req. Date</th>
                  <th className="text-center px-4 py-3 whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {forms.map((f) => (
                  <tr key={f.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3 font-medium text-blue-600 whitespace-nowrap">{f.work_order_no}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{formatDMY(f.wo_date) || '—'}</td>
                    <td className="px-4 py-3 text-slate-700 max-w-[220px] truncate">{f.product_description || '—'}</td>
                    <td className="px-4 py-3 text-slate-700">{f.customer_name || '—'}</td>
                    <td className="px-4 py-3 text-slate-700">{f.req_qty || '—'}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{formatDMY(f.req_date) || '—'}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          onClick={() => setViewingForm(f)}
                          className="text-xs font-medium text-slate-600 hover:text-slate-900 px-2 py-1 rounded border border-slate-200 hover:bg-slate-100 transition-colors"
                        >
                          View / Download
                        </button>
                        <button
                          onClick={() => {
                            setEditingForm(f)
                            setShowFormModal(true)
                          }}
                          className="p-1.5 rounded border border-slate-200 text-blue-600 hover:bg-blue-50 transition-colors"
                          title="Edit"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {forms.map((f) => (
            <Card key={f.id} className="p-5 flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <span className="font-bold text-slate-900">{f.work_order_no}</span>
                <span className="text-xs text-slate-500 flex-shrink-0">
                  {f.created_at ? new Date(f.created_at).toLocaleDateString('en-GB') : ''}
                </span>
              </div>
              <div className="text-sm text-slate-700 space-y-0.5">
                <p>
                  <span className="text-slate-500">Product:</span> {f.product_description || '—'}
                </p>
                <p>
                  <span className="text-slate-500">Customer:</span> {f.customer_name || '—'}
                </p>
                <p>
                  <span className="text-slate-500">Req. Qty:</span> {f.req_qty || '—'} &nbsp;
                  <span className="text-slate-500">Req. Date:</span> {formatDMY(f.req_date) || '—'}
                </p>
              </div>
              <div className="flex items-center gap-2 mt-2">
                <Button variant="outline" size="sm" className="gap-2" onClick={() => setViewingForm(f)}>
                  View / Download
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={() => {
                    setEditingForm(f)
                    setShowFormModal(true)
                  }}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* New / Edit work order modal */}
      {showFormModal && (
        <PlanWorkOrderFormModal
          initial={editingForm}
          onClose={() => {
            setShowFormModal(false)
            setEditingForm(null)
          }}
          onSaved={() => {
            setShowFormModal(false)
            setEditingForm(null)
            fetchForms()
          }}
        />
      )}

      {/* View / download modal */}
      {viewingForm && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-8"
          onClick={(e) => {
            if (e.target === e.currentTarget) setViewingForm(null)
          }}
        >
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl mx-4 relative p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900">
                Work Order — {viewingForm.work_order_no}
              </h2>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  className="gap-2"
                  onClick={handleDownloadPdf}
                  disabled={isDownloadingPdf}
                >
                  {isDownloadingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                  {isDownloadingPdf ? 'Generating PDF...' : 'Download PDF'}
                </Button>
                <button
                  onClick={() => setViewingForm(null)}
                  className="w-9 h-9 flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  <X className="w-5 h-5 text-slate-600" />
                </button>
              </div>
            </div>
            <div ref={printAreaRef} data-print-area className="overflow-x-auto bg-white">
              <PlanWorkOrderSheet data={viewingForm} editable={false} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function PlanWorkOrderFormModal({
  initial,
  onClose,
  onSaved,
}: {
  initial: PlanWorkOrderRecord | null
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState<PlanWorkOrderData>(() => initial ?? { ...EMPTY_PLAN_WORK_ORDER })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isEdit = !!initial

  const handleFieldChange = (field: keyof PlanWorkOrderData, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const handleSave = async () => {
    setError(null)
    if (!form.work_order_no.trim()) {
      setError('Please enter the Work Order No before saving.')
      return
    }
    setSaving(true)
    try {
      const res = await fetch(
        isEdit ? `/api/work-order-forms/${initial!.id}` : '/api/work-order-forms',
        {
          method: isEdit ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(form),
        },
      )
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Failed to save work order.')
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
          <h2 className="text-lg font-bold text-slate-900">
            {isEdit ? 'Edit Work Order' : 'New PLAN-R-02 Work Order'}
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
          <PlanWorkOrderSheet data={form} editable onFieldChange={handleFieldChange} />
        </div>

        <div className="flex gap-2 pt-5 mt-2 border-t">
          <Button onClick={handleSave} disabled={saving} className="gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Save Work Order'}
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  )
}
