'use client'

import React, { Suspense, useState } from 'react'
import { QuotationPrefill } from '@/components/crm/QuotationPrefill'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, AlertCircle, Loader2, Save, LayoutList, FileSpreadsheet } from 'lucide-react'
import {
  SalesQuotationSheet,
  EMPTY_SALES_QUOTATION,
  EMPTY_SALES_QUOTATION_ROW,
  type SalesQuotationData,
  type SalesQuotationRow,
} from '@/components/screens/production/SalesQuotationSheet'
import { SalesQuotationRegularForm } from '@/components/screens/production/SalesQuotationRegularForm'
import { useSalesQuotationExtras, withApprovedSupplier } from '@/components/screens/production/useSalesQuotationExtras'
import { useSalesQuotationLineItems } from '@/components/screens/production/useSalesQuotationLineItems'
import { validateStructuredQuotation } from '@/lib/sales-quotation-calc'
import type { SqAttachment } from '@/lib/sales-quotation-extras'

type ViewMode = 'form-ui' | 'regular-form'

export default function NewSalesQuotationPage() {
  const router = useRouter()
  const [viewMode, setViewMode] = useState<ViewMode>('regular-form')
  const [form, setForm] = useState<SalesQuotationData>(() =>
    withApprovedSupplier({
      ...EMPTY_SALES_QUOTATION,
      sq_date: new Date().toISOString().slice(0, 10),
      amendment: '0',
      tax_type: 'within_state',
      discount_type: '',
      discount_value: '',
      sq_number_mode: 'automatic',
      round_off_mode: 'none',
      rows: EMPTY_SALES_QUOTATION.rows.map((r) => ({ ...r })),
    }),
  )
  const extras = useSalesQuotationExtras(setForm, '', { supplierMaster: true })
  const lineItems = useSalesQuotationLineItems(setForm)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleFieldChange = (field: keyof Omit<SalesQuotationData, 'rows'>, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const handleAttachmentsChange = (attachments: SqAttachment[]) => {
    setForm((prev) => ({ ...prev, attachments }))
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

  const handleRemoveRow = (rowIndex: number) => {
    setForm((prev) => {
      const rows = prev.rows.filter((_, ri) => ri !== rowIndex)
      return { ...prev, rows: rows.length > 0 ? rows : [{ ...EMPTY_SALES_QUOTATION_ROW }] }
    })
  }

  const handleSave = async () => {
    setError(null)
    const validationError = validateStructuredQuotation(form)
    if (validationError) {
      setError(validationError)
      return
    }
    setSaving(true)
    try {
      const res = await fetch('/api/sales-quotations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, orderId: 'none' }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Failed to save sales quotation.')
        return
      }
      router.push(`/dashboard/sales-quotation/${json.quotation.id}`)
    } catch {
      setError('Unexpected error. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <Suspense fallback={null}>
        <QuotationPrefill setForm={setForm} />
      </Suspense>
      <div className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard/sales-quotation"
            className="w-9 h-9 flex items-center justify-center border border-gray-200 rounded-lg hover:bg-gray-100 transition-colors"
          >
            <ArrowLeft size={16} className="text-gray-600" />
          </Link>
          <div>
            <h1 className="text-xl font-semibold text-gray-800">New Sales Quotation</h1>
            <p className="text-xs text-gray-500 mt-0.5">Fill in using the regular form or the exact printed sheet layout</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center bg-gray-100 rounded-lg p-1">
            <button
              type="button"
              onClick={() => setViewMode('regular-form')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                viewMode === 'regular-form' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              <LayoutList size={13} /> Regular Form
            </button>
            <button
              type="button"
              onClick={() => setViewMode('form-ui')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                viewMode === 'form-ui' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              <FileSpreadsheet size={13} /> Form UI (Sheet)
            </button>
          </div>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
          >
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            {saving ? 'Saving...' : 'Save Sales Quotation'}
          </button>
        </div>
      </div>

      <div className="px-6 py-6 max-w-6xl mx-auto">
        {error && (
          <div className="p-3 rounded-lg mb-4 flex gap-2 bg-red-50 border border-red-200 text-red-800">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span className="text-sm">{error}</span>
          </div>
        )}

        <div className="bg-white border border-gray-200 rounded-xl p-6">
          {viewMode === 'regular-form' ? (
            <SalesQuotationRegularForm
              data={form}
              onAttachmentsChange={handleAttachmentsChange}
              onFieldChange={handleFieldChange}
              onRowChange={handleRowChange}
              onAddRow={handleAddRow}
              onRemoveRow={handleRemoveRow}
              extras={extras}
              lineItems={lineItems}
            />
          ) : (
            <div className="overflow-x-auto">
              <SalesQuotationSheet
                data={form}
                editable
                onAttachmentsChange={handleAttachmentsChange}
                onFieldChange={handleFieldChange}
                onRowChange={handleRowChange}
                onAddRow={handleAddRow}
                onRemoveRow={handleRemoveRow}
                extras={extras}
                lineItems={lineItems}
              />
            </div>
          )}
        </div>

        <div className="flex gap-2 mt-4">
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
          >
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            {saving ? 'Saving...' : 'Save Sales Quotation'}
          </button>
          <Link
            href="/dashboard/sales-quotation"
            className="flex items-center gap-1.5 border border-gray-300 text-gray-600 text-sm px-4 py-2 rounded-lg hover:bg-gray-50 transition-colors"
          >
            Cancel
          </Link>
        </div>
      </div>
    </div>
  )
}
