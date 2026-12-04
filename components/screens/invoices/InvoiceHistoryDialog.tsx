'use client'

import Link from 'next/link'
import useSWR from 'swr'
import { Eye, X } from 'lucide-react'
import { formatDate, jsonFetcher, money } from './shared'

export function InvoiceHistoryDialog({
  invoiceId,
  currency,
  viewingVersion,
  onClose,
}: {
  invoiceId: string
  currency: string | null
  viewingVersion: number
  onClose: () => void
}) {
  const { data, error, isLoading } = useSWR(`/api/invoices/${encodeURIComponent(invoiceId)}/history`, jsonFetcher, {
    revalidateOnFocus: false,
  })
  const versions: any[] = data?.versions ?? []

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div role="dialog" aria-modal="true" aria-label="Invoice History" className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100">
          <h2 className="text-base font-semibold text-gray-800">
            Invoice History{data?.invoice?.invoice_number ? ` · ${data.invoice.invoice_number}` : ''}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-600">
            <X size={18} />
          </button>
        </div>
        <div className="p-5">
          {isLoading ? (
            <p className="text-sm text-gray-400">Loading history...</p>
          ) : error ? (
            <p role="alert" className="text-sm text-red-600">{(error as Error).message}</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-gray-500 uppercase tracking-wide bg-gray-50">
                  <th className="text-left px-3 py-2">Amendment</th>
                  <th className="text-left px-3 py-2">Invoice Date</th>
                  <th className="text-left px-3 py-2">Saved</th>
                  <th className="text-right px-3 py-2">Grand Total</th>
                  <th className="px-3 py-2"><span className="sr-only">Action</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {versions.map((v) => (
                  <tr key={v.amendment_number} className={v.amendment_number === viewingVersion ? 'bg-blue-50/60' : ''}>
                    <td className="px-3 py-2 text-gray-800">
                      {v.amendment_number}
                      {v.is_current && <span className="ml-2 text-[11px] text-green-700 bg-green-100 rounded px-1.5 py-0.5">Latest</span>}
                    </td>
                    <td className="px-3 py-2 text-gray-600">{formatDate(v.invoice_date)}</td>
                    <td className="px-3 py-2 text-gray-600">{formatDate(v.saved_at)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-gray-800">{money(v.grand_total, currency)}</td>
                    <td className="px-3 py-2 text-right">
                      <Link
                        href={
                          v.is_current
                            ? `/dashboard/invoices/${invoiceId}`
                            : `/dashboard/invoices/${invoiceId}?version=${v.amendment_number}`
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-gray-200 text-gray-600 hover:bg-gray-100 text-xs"
                      >
                        <Eye size={12} /> View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="text-xs text-gray-400 mt-3">
            Viewing a version never creates an Invoice, changes quantities or records payments. Open a version to download or reprint it.
          </p>
        </div>
      </div>
    </div>
  )
}
