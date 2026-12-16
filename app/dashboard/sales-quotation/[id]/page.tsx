'use client'

import React, { useEffect, useRef, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft,
  AlertCircle,
  Loader2,
  FileSpreadsheet,
  FileDown,
  PackageCheck,
  ExternalLink,
  FilePenLine,
  History,
  Copy,
} from 'lucide-react'
import {
  SalesQuotationSheet,
  type SalesQuotationData,
} from '@/components/screens/production/SalesQuotationSheet'
import { exportSalesQuotationToExcel } from '@/components/screens/production/exportSalesQuotation'
import { downloadSalesQuotationTextPdf } from '@/lib/sales-quotation-text-pdf'

interface SalesQuotationRecord extends SalesQuotationData {
  id: string
  created_at: string
  order_id: string | null
  is_latest?: boolean
}

export default function SalesQuotationViewPage() {
  const params = useParams()
  const router = useRouter()
  const id = params?.id as string

  const [quotation, setQuotation] = useState<SalesQuotationRecord | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [downloadingPdf, setDownloadingPdf] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [generatedOrderNumber, setGeneratedOrderNumber] = useState<string | null>(null)

  const printRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!id) return
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    fetch(`/api/sales-quotations/${id}`)
      .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
      .then(({ ok, json }) => {
        if (cancelled) return
        if (!ok) {
          setLoadError(json.error || 'Failed to load sales quotation.')
          return
        }
        setQuotation(json.quotation)
      })
      .catch(() => {
        if (!cancelled) setLoadError('Failed to load sales quotation.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [id])

  const handleDownloadPdf = async () => {
    if (!quotation) return
    setDownloadingPdf(true)
    try {
      await downloadSalesQuotationTextPdf(
        quotation,
        `Sales-Quotation-${quotation.sq_number || quotation.id}.pdf`,
      )
    } finally {
      setDownloadingPdf(false)
    }
  }

  const handleGenerateOrder = async () => {
    if (!quotation) return
    setActionError(null)
    setGenerating(true)
    try {
      const res = await fetch(`/api/sales-quotations/${quotation.id}/generate-order`, {
        method: 'POST',
      })
      const json = await res.json()
      if (!res.ok) {
        setActionError(json.error || 'Failed to generate order from this quotation.')
        if (json.order?.id) {
          setQuotation((prev) => (prev ? { ...prev, order_id: json.order.id } : prev))
        }
        return
      }
      setQuotation((prev) => (prev ? { ...prev, order_id: json.order.id } : prev))
      setGeneratedOrderNumber(json.orderNumber)
    } catch {
      setActionError('Unexpected error. Please try again.')
    } finally {
      setGenerating(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard/sales-quotation"
            className="w-9 h-9 flex items-center justify-center border border-gray-200 rounded-lg hover:bg-gray-100 transition-colors"
          >
            <ArrowLeft size={16} className="text-gray-600" />
          </Link>
          <div>
            <h1 className="text-xl font-semibold text-gray-800">
              Sales Quotation {quotation?.sq_number ? `— ${quotation.sq_number}` : ''}
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">View, download, or convert this quotation into an order</p>
          </div>
        </div>

        {quotation && (
          <div className="flex items-center gap-2 flex-wrap">
            {quotation.is_latest !== false && (
              <Link
                href={`/dashboard/sales-quotation/${quotation.id}/amend`}
                className="flex items-center gap-1.5 border border-amber-300 bg-amber-50 text-amber-800 text-sm font-medium px-4 py-2 rounded-lg hover:bg-amber-100 transition-colors"
              >
                <FilePenLine size={15} /> Amend Quotation
              </Link>
            )}
            <Link
              href={`/dashboard/sales-quotation/${quotation.id}/duplicate`}
              className="flex items-center gap-1.5 border border-gray-300 text-gray-700 text-sm font-medium px-4 py-2 rounded-lg hover:bg-gray-50 transition-colors"
            >
              <Copy size={15} /> Duplicate Quotation
            </Link>
            <Link
              href={`/dashboard/sales-quotation/${quotation.id}/history`}
              className="flex items-center gap-1.5 border border-gray-300 text-gray-700 text-sm font-medium px-4 py-2 rounded-lg hover:bg-gray-50 transition-colors"
            >
              <History size={15} /> View History
            </Link>
            <button
              onClick={() => exportSalesQuotationToExcel(quotation)}
              className="flex items-center gap-1.5 border border-gray-300 text-gray-700 text-sm font-medium px-4 py-2 rounded-lg hover:bg-gray-50 transition-colors"
            >
              <FileSpreadsheet size={15} /> Download Excel
            </button>
            <button
              onClick={handleDownloadPdf}
              disabled={downloadingPdf}
              className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-900 disabled:opacity-60 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
            >
              {downloadingPdf ? <Loader2 size={15} className="animate-spin" /> : <FileDown size={15} />}
              {downloadingPdf ? 'Preparing PDF...' : 'Download PDF'}
            </button>
            {quotation.order_id ? (
              <Link
                href={`/dashboard/orders?orderId=${quotation.order_id}`}
                className="flex items-center gap-1.5 bg-green-600 hover:bg-green-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
              >
                <ExternalLink size={15} /> View Generated Order
              </Link>
            ) : (
              <Link
                href={`/dashboard/orders/new?fromQuotation=${quotation.id}`}
                className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
              >
                <PackageCheck size={15} /> Generate Order
              </Link>
            )}
          </div>
        )}
      </div>

      <div className="px-6 py-6 max-w-6xl mx-auto space-y-4">
        {quotation && quotation.is_latest === false && (
          <div className="p-3 rounded-lg flex items-center justify-between gap-2 bg-amber-50 border border-amber-200 text-amber-800">
            <span className="text-sm">
              This is an earlier version (Amendment {quotation.amendment || '0'}). It is kept unchanged for viewing and download.
            </span>
            <Link
              href={`/dashboard/sales-quotation/${quotation.id}/history`}
              className="text-sm font-semibold underline whitespace-nowrap"
            >
              View History
            </Link>
          </div>
        )}
        {actionError && (
          <div className="p-3 rounded-lg flex gap-2 bg-red-50 border border-red-200 text-red-800">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span className="text-sm">{actionError}</span>
          </div>
        )}
        {generatedOrderNumber && (
          <div className="p-3 rounded-lg flex items-center justify-between gap-2 bg-green-50 border border-green-200 text-green-800">
            <span className="text-sm font-medium">
              Order {generatedOrderNumber} generated successfully from this sales quotation.
            </span>
            <Link
              href={`/dashboard/orders?orderId=${quotation?.order_id}`}
              className="text-sm font-semibold underline whitespace-nowrap"
            >
              View Order
            </Link>
          </div>
        )}

        {loading ? (
          <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-gray-400">
            <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
            Loading sales quotation...
          </div>
        ) : loadError ? (
          <div className="p-6 rounded-xl bg-red-50 border border-red-200 text-red-800 flex items-start gap-2">
            <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Couldn&apos;t load sales quotation</p>
              <p className="text-sm mt-1">{loadError}</p>
            </div>
          </div>
        ) : quotation ? (
          <div className="bg-white border border-gray-200 rounded-xl p-6 overflow-x-auto">
            <div ref={printRef}>
              <SalesQuotationSheet data={quotation} editable={false} />
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}
