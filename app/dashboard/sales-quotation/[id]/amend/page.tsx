'use client'

import React, { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, AlertCircle, Loader2, Save, LayoutList, FileSpreadsheet } from 'lucide-react'
import {
  SalesQuotationSheet,
  EMPTY_SALES_QUOTATION_ROW,
  type SalesQuotationData,
  type SalesQuotationRow,
} from '@/components/screens/production/SalesQuotationSheet'
import { SalesQuotationRegularForm } from '@/components/screens/production/SalesQuotationRegularForm'
import { useSalesQuotationExtras, withApprovedSupplier } from '@/components/screens/production/useSalesQuotationExtras'
import { useSalesQuotationLineItems } from '@/components/screens/production/useSalesQuotationLineItems'
import { isStructuredTaxType, validateStructuredQuotation } from '@/lib/sales-quotation-calc'
import type { SqAttachment } from '@/lib/sales-quotation-extras'

type ViewMode = 'form-ui' | 'regular-form'

export default function AmendSalesQuotationPage() {
  const params = useParams()
  const router = useRouter()
  const id = params?.id as string

  const [viewMode, setViewMode] = useState<ViewMode>('regular-form')
  const [form, setForm] = useState<SalesQuotationData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const baseExtras = useSalesQuotationExtras(
    setForm as React.Dispatch<React.SetStateAction<SalesQuotationData>>,
  )
  const extras = { ...baseExtras, lockSqNumber: true }
  const lineItems = useSalesQuotationLineItems(
    setForm as React.Dispatch<React.SetStateAction<SalesQuotationData>>,
  )

  useEffect(() => {
    if (!id) return
    let cancelled = false
    fetch(`/api/sales-quotations/${id}`)
      .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
      .then(({ ok, json }) => {
        if (cancelled) return
        if (!ok) {
          setLoadError(json.error || 'Failed to load sales quotation.')
          return
        }
        const q = json.quotation
        if (q.is_latest === false) {
          setLoadError('Only the latest version of a quotation can be amended.')
          return
        }
        const current = Number.parseInt(String(q.amendment ?? '0'), 10)
        setForm(
          withApprovedSupplier({
            ...q,
            // Optional fields are null in the database; the form expects strings.
            ...Object.fromEntries(
              Object.entries(q as Record<string, unknown>)
                .filter(([, value]) => value === null)
                .map(([key]) => [key, '']),
            ),
            sq_date: new Date().toISOString().slice(0, 10),
            // Older quotations stored payment terms in the former header field.
            payment_terms_footer: q.payment_terms_footer || q.payment_terms || '',
            // Display only — the server assigns the real next amendment number on save.
            amendment: String((Number.isNaN(current) ? 0 : current) + 1),
          }),
        )
      })
      .catch(() => {
        if (!cancelled) setLoadError('Failed to load sales quotation.')
      })
    return () => {
      cancelled = true
    }
  }, [id])

  const updateForm = (updater: (prev: SalesQuotationData) => SalesQuotationData) => {
    setForm((prev) => (prev ? updater(prev) : prev))
  }

  const handleFieldChange = (field: keyof Omit<SalesQuotationData, 'rows'>, value: string) => {
    updateForm((prev) => ({ ...prev, [field]: value }))
  }

  const handleAttachmentsChange = (attachments: SqAttachment[]) => {
    updateForm((prev) => ({ ...prev, attachments }))
  }

  const handleRowChange = (rowIndex: number, field: keyof SalesQuotationRow, value: string) => {
    updateForm((prev) => ({
      ...prev,
      rows: prev.rows.map((r, ri) => (ri !== rowIndex ? r : { ...r, [field]: value })),
    }))
  }

  const handleAddRow = () => {
    updateForm((prev) => ({ ...prev, rows: [...prev.rows, { ...EMPTY_SALES_QUOTATION_ROW }] }))
  }

  const handleRemoveRow = (rowIndex: number) => {
    updateForm((prev) => {
      const rows = prev.rows.filter((_, ri) => ri !== rowIndex)
      return { ...prev, rows: rows.length > 0 ? rows : [{ ...EMPTY_SALES_QUOTATION_ROW }] }
    })
  }

  const handleSave = async () => {
    if (!form) return
    setError(null)
    if (isStructuredTaxType(form.tax_type)) {
      const validationError = validateStructuredQuotation(form)
      if (validationError) {
        setError(validationError)
        return
      }
    }
    setSaving(true)
    try {
      const res = await fetch(`/api/sales-quotations/${id}/amend`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Failed to save amendment.')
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
      <div className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <Link
            href={`/dashboard/sales-quotation/${id}`}
            className="w-9 h-9 flex items-center justify-center border border-gray-200 rounded-lg hover:bg-gray-100 transition-colors"
            aria-label="Back to quotation"
          >
            <ArrowLeft size={16} className="text-gray-600" />
          </Link>
          <div>
            <h1 className="text-xl font-semibold text-gray-800">
              Amend Sales Quotation {form?.sq_number ? `— ${form.sq_number}` : ''}
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Nothing is saved until you click Save Amendment. The earlier version stays unchanged.
            </p>
          </div>
        </div>

        {form && (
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
              {saving ? 'Saving...' : 'Save Amendment'}
            </button>
          </div>
        )}
      </div>

      <div className="px-6 py-6 max-w-6xl mx-auto">
        {error && (
          <div className="p-3 rounded-lg mb-4 flex gap-2 bg-red-50 border border-red-200 text-red-800">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span className="text-sm">{error}</span>
          </div>
        )}

        {loadError ? (
          <div className="p-6 rounded-xl bg-red-50 border border-red-200 text-red-800 flex items-start gap-2">
            <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Couldn&apos;t open quotation for amendment</p>
              <p className="text-sm mt-1">{loadError}</p>
            </div>
          </div>
        ) : !form ? (
          <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-gray-400">
            <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
            Loading sales quotation...
          </div>
        ) : (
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
        )}
      </div>
    </div>
  )
}
