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
  FileText,
  FileSpreadsheet,
} from 'lucide-react'
import {
  SalesQuotationSheet,
  EMPTY_SALES_QUOTATION,
  EMPTY_SALES_QUOTATION_ROW,
  type SalesQuotationData,
  type SalesQuotationRow,
} from './production/SalesQuotationSheet'
import { exportSalesQuotationToExcel } from './production/exportSalesQuotation'

interface SalesQuotationRecord extends SalesQuotationData {
  id: string
  created_at: string
}

export function SalesQuotationReports({ orderId }: { orderId: string }) {
  const [quotations, setQuotations] = useState<SalesQuotationRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [showNewModal, setShowNewModal] = useState(false)
  const [viewingQuotation, setViewingQuotation] = useState<SalesQuotationRecord | null>(null)

  const fetchQuotations = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await fetch(`/api/sales-quotations?orderId=${orderId || 'none'}`)
      const json = await res.json()
      if (!res.ok) {
        setLoadError(json.error || 'Failed to load sales quotations.')
        return
      }
      setQuotations(json.quotations ?? [])
    } catch {
      setLoadError('Failed to load sales quotations.')
    } finally {
      setLoading(false)
    }
  }, [orderId])

  useEffect(() => {
    fetchQuotations()
  }, [fetchQuotations])

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Sales Quotation</h1>
          <p className="text-slate-500 mt-2">
            Fill in, save, and download Vithram Sales Quotation forms as PDF or Excel.
          </p>
        </div>
        <Button onClick={() => setShowNewModal(true)} className="gap-2 flex-shrink-0">
          <Plus className="w-4 h-4" />
          New Sales Quotation
        </Button>
      </div>

      {/* List of saved quotations */}
      {loading ? (
        <Card className="p-8 text-center text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
          Loading sales quotations...
        </Card>
      ) : loadError ? (
        <Card className="p-6 bg-red-50 border-red-200 text-red-800 flex items-start gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Couldn&apos;t load sales quotations</p>
            <p className="text-sm mt-1">{loadError}</p>
          </div>
        </Card>
      ) : quotations.length === 0 ? (
        <Card className="p-10 text-center">
          <FileText className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="font-semibold text-slate-700">No sales quotations yet</p>
          <p className="text-sm text-slate-500 mt-1">
            Click &quot;New Sales Quotation&quot; to fill out and save the first one.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {quotations.map((q) => (
            <Card key={q.id} className="p-5 flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <span className="font-bold text-slate-900">{q.sq_number || q.title || 'Sales Quotation'}</span>
                <span className="text-xs text-slate-500 flex-shrink-0">
                  {q.created_at ? new Date(q.created_at).toLocaleDateString('en-GB') : ''}
                </span>
              </div>
              <div className="text-sm text-slate-700">
                <p>
                  <span className="text-slate-500">SQ Date:</span> {q.sq_date || '—'}
                </p>
                <p>
                  <span className="text-slate-500">Buyer:</span>{' '}
                  {q.buyer_name || '—'}
                </p>
                <p>
                  <span className="text-slate-500">Items:</span> {q.rows?.length ?? 0} line
                  {q.rows?.length === 1 ? '' : 's'}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="mt-2 gap-2 self-start"
                onClick={() => setViewingQuotation(q)}
              >
                View / Download
              </Button>
            </Card>
          ))}
        </div>
      )}

      {/* New sales quotation modal */}
      {showNewModal && (
        <NewSalesQuotationModal
          orderId={orderId}
          onClose={() => setShowNewModal(false)}
          onSaved={() => {
            setShowNewModal(false)
            fetchQuotations()
          }}
        />
      )}

      {/* View / print / export modal */}
      {viewingQuotation && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-8"
          onClick={(e) => {
            if (e.target === e.currentTarget) setViewingQuotation(null)
          }}
          data-print-root
        >
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl mx-4 relative p-6">
            <div className="flex items-center justify-between mb-4 print:hidden">
              <h2 className="text-lg font-bold text-slate-900">
                Sales Quotation {viewingQuotation.sq_number ? `— ${viewingQuotation.sq_number}` : ''}
              </h2>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-2"
                  onClick={() => exportSalesQuotationToExcel(viewingQuotation)}
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  Download Excel
                </Button>
                <Button size="sm" className="gap-2" onClick={() => window.print()}>
                  <Printer className="w-4 h-4" />
                  Print / Download PDF
                </Button>
                <button
                  onClick={() => setViewingQuotation(null)}
                  className="w-9 h-9 flex items-center justify-center border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  <X className="w-5 h-5 text-slate-600" />
                </button>
              </div>
            </div>
            <div data-print-area className="overflow-x-auto">
              <SalesQuotationSheet data={viewingQuotation} editable={false} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function NewSalesQuotationModal({
  orderId,
  onClose,
  onSaved,
}: {
  orderId: string
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState<SalesQuotationData>(() => ({
    ...EMPTY_SALES_QUOTATION,
    rows: EMPTY_SALES_QUOTATION.rows.map((r) => ({ ...r })),
  }))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleFieldChange = (field: keyof Omit<SalesQuotationData, 'rows'>, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const handleRowChange = (rowIndex: number, field: keyof SalesQuotationRow, value: string) => {
    setForm((prev) => ({
      ...prev,
      rows: prev.rows.map((r, ri) => (ri !== rowIndex ? r : { ...r, [field]: value })),
    }))
  }

  const handleAddRow = () => {
    setForm((prev) => ({ ...prev, rows: [...prev.rows, { ...EMPTY_SALES_QUOTATION_ROW }] }))
  }

  /** Removes a row. Always leaves at least one empty row on the sheet. */
  const handleRemoveRow = (rowIndex: number) => {
    setForm((prev) => {
      const rows = prev.rows.filter((_, ri) => ri !== rowIndex)
      return { ...prev, rows: rows.length > 0 ? rows : [{ ...EMPTY_SALES_QUOTATION_ROW }] }
    })
  }

  const handleSave = async () => {
    setError(null)
    setSaving(true)
    try {
      const res = await fetch('/api/sales-quotations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, orderId }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Failed to save sales quotation.')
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
          <h2 className="text-lg font-bold text-slate-900">New Sales Quotation</h2>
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
          <SalesQuotationSheet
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
            {saving ? 'Saving...' : 'Save Sales Quotation'}
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  )
}
