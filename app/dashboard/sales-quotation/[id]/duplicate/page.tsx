'use client'

import React, { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, AlertCircle, Info, Loader2, Save, LayoutList, FileSpreadsheet } from 'lucide-react'
import {
  SalesQuotationSheet,
  EMPTY_SALES_QUOTATION_ROW,
  type SalesQuotationData,
  type SalesQuotationRow,
} from '@/components/screens/production/SalesQuotationSheet'
import { SalesQuotationRegularForm } from '@/components/screens/production/SalesQuotationRegularForm'
import { useSalesQuotationExtras } from '@/components/screens/production/useSalesQuotationExtras'
import { useSalesQuotationLineItems } from '@/components/screens/production/useSalesQuotationLineItems'
import { isStructuredTaxType, validateStructuredQuotation } from '@/lib/sales-quotation-calc'
import type { SqAttachment } from '@/lib/sales-quotation-extras'

type ViewMode = 'form-ui' | 'regular-form'

interface DuplicateSource {
  sqNumber: string
  amendment: string
}

export default function DuplicateSalesQuotationPage() {
  const params = useParams()
  const router = useRouter()
  const id = params?.id as string

  const [viewMode, setViewMode] = useState<ViewMode>('regular-form')
  const [form, setForm] = useState<SalesQuotationData | null>(null)
  const [source, setSource] = useState<DuplicateSource | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const extras = useSalesQuotationExtras(
    setForm as React.Dispatch<React.SetStateAction<SalesQuotationData>>,
    '',
    { supplierMaster: true },
  )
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
        setSource({ sqNumber: String(q.sq_number ?? ''), amendment: String(q.amendment ?? '0') })
        setForm({
          ...q,
          // A duplicate is a new quotation: it needs its own SQ Number and starts at Amendment 0.
          sq_number: '',
          sq_number_mode: 'automatic',
          sq_date: new Date().toISOString().slice(0, 10),
          amendment: '0',
          // Older quotations stored payment terms in the former header field.
          payment_terms_footer: q.payment_terms_footer || q.payment_terms || '',
        })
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

    const manualNumber = form.sq_number_mode === 'manual'
    const newNumber = String(form.sq_number ?? '').trim()
    if (manualNumber && !newNumber) {
      setError('Enter a new SQ Number for the duplicate quotation.')
      return
    }
    if (manualNumber && source && source.sqNumber.trim().toLowerCase() === newNumber.toLowerCase()) {
      setError('A duplicate must have a different SQ Number from the source quotation.')
      return
    }
    if (isStructuredTaxType(form.tax_type)) {
      const validationError = validateStructuredQuotation(form)
      if (validationError) {
        setError(validationError)
        return
      }
    }

    setSaving(true)
    try {
      const res = await fetch('/api/sales-quotations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, orderId: 'none', duplicatedFromId: id }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error ?? 'Failed to save duplicate quotation.')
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
            <h1 className="text-xl font-semibold text-gray-800">Duplicate Sales Quotation</h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Nothing is saved until you click Save Duplicate. The source quotation stays unchanged.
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
              {saving ? 'Saving...' : 'Save Duplicate'}
            </button>
          </div>
        )}
      </div>

      <div className="px-6 py-6 max-w-6xl mx-auto space-y-4">
        {source && !loadError && (
          <div className="p-3 rounded-lg flex gap-2 bg-blue-50 border border-blue-200 text-blue-900">
            <Info className="w-5 h-5 flex-shrink-0" />
            <span className="text-sm">
              Copied from {source.sqNumber || 'quotation'} (Amendment {source.amendment}). It will be saved as a separate
              new quotation with its own SQ Number (automatic, or switch to Manual to type one). You can change the customer, prices and other details.
            </span>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg flex gap-2 bg-red-50 border border-red-200 text-red-800">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span className="text-sm">{error}</span>
          </div>
        )}

        {loadError ? (
          <div className="p-6 rounded-xl bg-red-50 border border-red-200 text-red-800 flex items-start gap-2">
            <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Couldn&apos;t open quotation for duplication</p>
              <p className="text-sm mt-1">{loadError}</p>
            </div>
          </div>
        ) : !form ? (
          <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-gray-400">
            <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
            Loading sales quotation...
          </div>
        ) : (
          <>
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

            <div className="flex gap-2">
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
              >
                {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                {saving ? 'Saving...' : 'Save Duplicate'}
              </button>
              <Link
                href={`/dashboard/sales-quotation/${id}`}
                className="flex items-center gap-1.5 border border-gray-300 text-gray-600 text-sm px-4 py-2 rounded-lg hover:bg-gray-50 transition-colors"
              >
                Cancel
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
