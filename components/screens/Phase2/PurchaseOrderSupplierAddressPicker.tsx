'use client'

import { useEffect } from 'react'
import { X } from 'lucide-react'

export interface SupplierAddress {
  id?: string
  label: string | null
  address_line1: string | null
  address_line2: string | null
  city: string | null
  state: string | null
  pincode: string | null
  country: string | null
  is_default?: boolean
}

export function formatSupplierAddress(a: Partial<SupplierAddress> | null | undefined): string {
  if (!a) return ''
  const cityLine = [a.city, a.state, a.pincode].filter(Boolean).join(', ')
  return [a.address_line1, a.address_line2, cityLine, a.country].filter(Boolean).join('\n')
}

interface Props {
  open: boolean
  supplierName: string
  addresses: SupplierAddress[]
  loading?: boolean
  selectedId: string
  onSelect: (address: SupplierAddress) => void
  onClose: () => void
}

/** Select-only list of the supplier's saved locations. Addresses are edited in Supplier Master. */
export function PurchaseOrderSupplierAddressPicker({
  open, supplierName, addresses, loading, selectedId, onSelect, onClose,
}: Props) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Select supplier location"
        className="flex max-h-[80vh] w-full max-w-lg flex-col rounded-lg bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-3">
          <h3 className="text-sm font-semibold text-gray-900">Select Location — {supplierName}</h3>
          <button type="button" onClick={onClose} className="rounded p-1 text-gray-400 hover:bg-gray-100" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <p className="py-6 text-center text-sm text-gray-500">Loading locations…</p>
          ) : addresses.length === 0 ? (
            <p className="py-6 text-center text-sm text-gray-500">
              This supplier has no saved locations. Add them in Supplier Master.
            </p>
          ) : (
            <ul className="space-y-2">
              {addresses.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(a)}
                    className={`w-full rounded-lg border px-4 py-3 text-left hover:border-blue-400 hover:bg-blue-50 ${
                      a.id === selectedId ? 'border-blue-500 bg-blue-50' : 'border-gray-200'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-gray-900">{a.label}</span>
                      {a.is_default && (
                        <span className="rounded bg-green-100 px-1.5 py-0.5 text-[10px] font-semibold text-green-700">Default</span>
                      )}
                    </div>
                    <p className="mt-1 whitespace-pre-line text-xs text-gray-600">{formatSupplierAddress(a)}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
