'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import useSWR from 'swr'
import { Loader2, X } from 'lucide-react'
import { OcSelectorDialog } from './OcSelectorDialog'
import { creationModeLabel, jsonFetcher } from './shared'

export interface FlowOrder {
  id: string
  order_number: string
}

interface Props {
  /** When given (OC preview), the OC is already chosen and the selector is skipped. */
  order?: FlowOrder
  onClose: () => void
}

function ChoiceDialog({ order, onClose }: { order: FlowOrder; onClose: () => void }) {
  const router = useRouter()
  const { data, error, isLoading } = useSWR(
    `/api/invoices/availability?orderId=${encodeURIComponent(order.id)}`,
    jsonFetcher,
    { revalidateOnFocus: false },
  )
  const canCreate = !!data?.canCreate
  const hasInvoiced = !!data?.hasInvoicedQuantity

  const go = (mode: 'full' | 'partial') => {
    router.push(`/dashboard/invoices/new?orderId=${encodeURIComponent(order.id)}&mode=${mode}`)
  }

  const optionClass =
    'text-left w-full border border-gray-200 rounded-xl p-4 hover:border-blue-500 hover:bg-blue-50/40 transition-colors disabled:opacity-50 disabled:hover:border-gray-200 disabled:hover:bg-transparent'

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 px-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      data-invoice-flow
    >
      <div role="dialog" aria-modal="true" aria-label="Create Invoice" className="bg-white rounded-xl shadow-2xl w-full max-w-md">
        <div className="flex items-start justify-between px-5 py-4 border-b border-gray-200">
          <div>
            <h2 className="text-base font-semibold text-gray-800">Create Invoice</h2>
            <p className="text-xs text-gray-500 mt-0.5">OC {order.order_number}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-600 p-1">
            <X size={18} />
          </button>
        </div>
        <div className="p-5 space-y-3">
          {isLoading ? (
            <div className="py-8 text-center text-gray-400 text-sm">
              <Loader2 size={20} className="animate-spin mx-auto mb-2" />
              Checking remaining quantities...
            </div>
          ) : error ? (
            <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
              {(error as Error).message}
            </p>
          ) : !canCreate ? (
            <p className="text-sm text-gray-700 bg-gray-50 border border-gray-200 rounded-lg px-4 py-3">
              Every quantity on this OC has already been invoiced.
            </p>
          ) : (
            <>
              <button type="button" className={optionClass} onClick={() => go('full')}>
                <p className="text-sm font-semibold text-gray-800">{creationModeLabel('full', hasInvoiced)}</p>
                <p className="text-xs text-gray-500 mt-1">
                  {hasInvoiced
                    ? 'Prepare an Invoice for only the quantities not already invoiced.'
                    : 'Prepare an Invoice for all remaining OC quantities.'}
                </p>
              </button>
              <button type="button" className={optionClass} onClick={() => go('partial')}>
                <p className="text-sm font-semibold text-gray-800">Partial Invoice</p>
                <p className="text-xs text-gray-500 mt-1">Prepare an Invoice for selected OC lines and quantities.</p>
              </button>
              <p className="text-[11px] text-gray-400">Nothing is issued until you create the Invoice on the next page.</p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * Single entry flow for every creation path: (OC selector) -> creation choices ->
 * Invoice preparation page. The Invoice list, the OC preview and "change source OC"
 * all use this component so they behave identically.
 */
export function CreateInvoiceFlow({ order, onClose }: Props) {
  const [picked, setPicked] = useState<FlowOrder | null>(order ?? null)

  if (!picked) {
    return (
      <OcSelectorDialog
        onClose={onClose}
        onSelect={(o) => setPicked({ id: o.id, order_number: o.order_number })}
      />
    )
  }
  return <ChoiceDialog order={picked} onClose={onClose} />
}
