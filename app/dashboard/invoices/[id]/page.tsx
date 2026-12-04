'use client'

import { Suspense, use } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import useSWR from 'swr'
import { Loader2 } from 'lucide-react'
import { InvoicePrepareForm } from '@/components/screens/invoices/InvoicePrepareForm'
import { SavedInvoiceView, type SavedInvoiceAction } from '@/components/screens/invoices/SavedInvoiceView'
import { jsonFetcher } from '@/components/screens/invoices/shared'

function InvoiceDetail({ id }: { id: string }) {
  const search = useSearchParams()
  const version = search.get('version')
  const wantsAmend = search.get('amend') === '1'
  const actionParam = search.get('action')
  const initialAction: SavedInvoiceAction =
    actionParam === 'download' || actionParam === 'pay' || actionParam === 'history' ? actionParam : ''

  const url = `/api/invoices/${encodeURIComponent(id)}${version ? `?version=${encodeURIComponent(version)}` : ''}`
  const { data, error, isLoading } = useSWR(url, jsonFetcher, { revalidateOnFocus: false })

  if (isLoading) {
    return (
      <div className="py-20 text-center text-gray-400 text-sm">
        <Loader2 size={22} className="animate-spin mx-auto mb-2" />
        Loading Invoice...
      </div>
    )
  }

  if (error || !data?.invoice) {
    return (
      <div className="max-w-xl mx-auto mt-10 px-6">
        <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          {(error as Error)?.message || 'Invoice not found.'}
        </p>
        <Link href="/dashboard/invoices" className="inline-block mt-4 text-sm text-blue-600 hover:underline">
          Back to Invoices
        </Link>
      </div>
    )
  }

  const invoice = data.invoice
  if (invoice.status === 'draft') {
    return (
      <div className="min-h-screen bg-gray-50">
        <InvoicePrepareForm orderId={invoice.order_id} mode={invoice.creation_mode} draft={invoice} />
      </div>
    )
  }

  if (wantsAmend && !data.historic) {
    return (
      <div className="min-h-screen bg-gray-50">
        <InvoicePrepareForm orderId={invoice.order_id} mode={invoice.creation_mode} amendInvoice={invoice} />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <SavedInvoiceView
        invoice={invoice}
        historic={!!data.historic}
        currentAmendmentNumber={data.currentAmendmentNumber}
        initialAction={initialAction}
      />
    </div>
  )
}

export default function InvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  return (
    <Suspense fallback={null}>
      <InvoiceDetail id={id} />
    </Suspense>
  )
}
