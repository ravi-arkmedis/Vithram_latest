'use client'

import { useState } from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { FilePlus2, Receipt } from 'lucide-react'
import { CreateInvoiceFlow } from './CreateInvoiceFlow'
import { jsonFetcher } from './shared'

/**
 * "Create Invoice" / "View Invoices" shown below the OC document preview.
 * Rendered outside the printable area and hidden in print, so it never reaches the OC PDF.
 */
export function OcPreviewInvoiceActions({ orderId, orderNumber }: { orderId: string; orderNumber: string }) {
  const [open, setOpen] = useState(false)
  const { data, error, isLoading } = useSWR(
    `/api/invoices/availability?orderId=${encodeURIComponent(orderId)}`,
    jsonFetcher,
    { revalidateOnFocus: false },
  )

  const canCreate = !!data?.canCreate
  const disabledReason = isLoading
    ? 'Checking remaining quantities...'
    : error
      ? (error as Error).message
      : !canCreate
        ? 'All quantities on this OC have been invoiced.'
        : ''

  return (
    <div className="mt-4 print:hidden" data-invoice-actions>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setOpen(true)}
          disabled={!canCreate}
          title={disabledReason || undefined}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-50 disabled:hover:bg-blue-600 disabled:cursor-not-allowed"
        >
          <FilePlus2 size={16} /> Create Invoice
        </button>
        <Link
          href={`/dashboard/invoices?orderId=${encodeURIComponent(orderId)}`}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-medium"
        >
          <Receipt size={16} /> View Invoices
        </Link>
        {disabledReason && <span className="text-xs text-slate-500">{disabledReason}</span>}
      </div>
      {open && <CreateInvoiceFlow order={{ id: orderId, order_number: orderNumber }} onClose={() => setOpen(false)} />}
    </div>
  )
}
