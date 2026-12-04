'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Search, ShoppingCart } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

interface PurchaseOrder {
  id: string
  po_number: string
  supplier_name: string
  order_date: string
  delivery_date: string
  total_amount: number
  status: string
}

export default function PurchaseOrdersReference() {
  const { data, isLoading } = useSWR('/api/documents/master-data/purchase-orders', fetcher)
  const [searchTerm, setSearchTerm] = useState('')

  const orders = data?.orders || []
  const filtered = orders.filter(o =>
    o.po_number?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    o.supplier_name?.toLowerCase().includes(searchTerm.toLowerCase())
  )

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search purchase orders..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="text-sm text-gray-600 px-4 py-2 bg-gray-50 rounded-lg border border-gray-300">
          {filtered.length} / {orders.length}
        </div>
      </div>

      {isLoading ? (
        <div className="text-center py-8 text-gray-500">Loading purchase orders...</div>
      ) : (
        <div className="space-y-2">
          {filtered.map(order => (
            <Card key={order.id} className="p-4 hover:shadow-md transition">
              <div className="flex gap-3">
                <ShoppingCart className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between items-start gap-2">
                    <div>
                      <p className="font-semibold text-gray-900">{order.po_number}</p>
                      <p className="text-sm text-gray-600">{order.supplier_name}</p>
                    </div>
                    <span className={`text-xs px-2 py-1 rounded whitespace-nowrap ${
                      order.status === 'Completed'
                        ? 'bg-green-100 text-green-800'
                        : order.status === 'Pending'
                        ? 'bg-yellow-100 text-yellow-800'
                        : 'bg-gray-100 text-gray-800'
                    }`}>
                      {order.status}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-gray-600">
                    {order.order_date && <p>Order: {order.order_date}</p>}
                    {order.delivery_date && <p>Delivery: {order.delivery_date}</p>}
                    {order.total_amount && <p className="font-medium">Amount: {order.total_amount}</p>}
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
