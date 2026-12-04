'use client'

import React, { useEffect, useState } from 'react'
import { Card } from '@/components/ui/card'
import { ChevronDown, Loader2 } from 'lucide-react'

interface OrderOption {
  id: string
  order_number: string
  customer_name: string | null
}

interface OrderSelectorProps {
  value: string
  onChange: (orderId: string) => void
}

/**
 * Shared "Link to Order" dropdown used across the report/register tabs in
 * Documents Hub (every tab except Transaction Forms and Reference Data).
 *
 * `value === ''` means "No Order / Standalone" — reports saved while this is
 * selected are not linked to any order, and only standalone (unlinked)
 * reports are shown in that tab's list.
 *
 * `value === <order.id>` links any new report saved in that tab to that
 * order, and filters the list to show only that order's reports.
 */
export function OrderSelector({ value, onChange }: OrderSelectorProps) {
  const [orders, setOrders] = useState<OrderOption[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const res = await fetch('/api/orders')
        const json = await res.json()
        if (active && res.ok) {
          setOrders(json.orders ?? [])
        }
      } catch {
        // Silently ignore — the selector just falls back to "No Order"
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [])

  return (
    <Card className="p-6 bg-gradient-to-r from-amber-50 to-orange-50 border-amber-200">
      <label className="block text-sm font-semibold text-slate-700 mb-3">Link to Order</label>
      <div className="relative">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={loading}
          className="w-full px-4 py-3 pr-10 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 appearance-none bg-white text-slate-900 font-medium disabled:opacity-60"
        >
          <option value="">No Order / Not Required (Standalone)</option>
          {orders.map((o) => (
            <option key={o.id} value={o.id}>
              {o.order_number}
              {o.customer_name ? ` — ${o.customer_name}` : ''}
            </option>
          ))}
        </select>
        {loading ? (
          <Loader2 className="absolute right-3 top-3.5 w-5 h-5 text-slate-400 animate-spin" />
        ) : (
          <ChevronDown className="absolute right-3 top-3.5 w-5 h-5 text-slate-400 pointer-events-none" />
        )}
      </div>
      <p className="text-xs text-slate-500 mt-2">
        {value
          ? "New reports saved in this tab will be linked to the selected order, and only that order's reports are shown below."
          : 'Showing standalone reports not linked to any order. Select an order above to link new reports to it.'}
      </p>
    </Card>
  )
}
