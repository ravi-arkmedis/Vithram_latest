'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Search, Package, AlertCircle } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

interface Stock {
  id: string
  register_number: string
  material_code: string
  material_name: string
  unit_of_measure: string
  opening_balance: number
  inward_qty: number
  outward_qty: number
  closing_balance: number
  reorder_level: number
  location: string
}

export default function StockRegisterReference() {
  const { data, isLoading } = useSWR('/api/documents/storage/stock', fetcher)
  const [searchTerm, setSearchTerm] = useState('')

  const stocks = data?.stocks || []
  const filtered = stocks.filter(s =>
    s.material_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    s.material_code?.toLowerCase().includes(searchTerm.toLowerCase())
  )

  const getLowStockAlert = (closing: number, reorder: number) => {
    if (closing <= reorder) return 'critical'
    if (closing <= reorder * 1.5) return 'warning'
    return 'normal'
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search stock..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="text-sm text-gray-600 px-4 py-2 bg-gray-50 rounded-lg border border-gray-300">
          {filtered.length} / {stocks.length}
        </div>
      </div>

      {isLoading ? (
        <div className="text-center py-8 text-gray-500">Loading stock...</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map(stock => {
            const alert = getLowStockAlert(stock.closing_balance, stock.reorder_level)
            return (
              <Card key={stock.id} className="p-4 hover:shadow-lg transition border-l-4" style={{
                borderLeftColor: alert === 'critical' ? '#dc2626' : alert === 'warning' ? '#f59e0b' : '#10b981'
              }}>
                <div className="flex gap-3">
                  <Package className="w-5 h-5 flex-shrink-0 mt-1" style={{
                    color: alert === 'critical' ? '#dc2626' : alert === 'warning' ? '#f59e0b' : '#10b981'
                  }} />
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-gray-900 truncate">{stock.material_name}</p>
                    <p className="text-sm text-gray-600">{stock.material_code}</p>
                    <div className="mt-2 space-y-1 text-xs text-gray-600">
                      <p>Location: {stock.location}</p>
                      <p className="font-medium">Current: {stock.closing_balance} {stock.unit_of_measure}</p>
                    </div>
                    <div className="mt-3 space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span>Reorder Level:</span>
                        <span className="font-medium">{stock.reorder_level}</span>
                      </div>
                      <div className="flex justify-between pb-1 border-b border-gray-200">
                        <span>Today Movement:</span>
                        <span className={`font-medium ${stock.inward_qty > stock.outward_qty ? 'text-green-700' : 'text-red-700'}`}>
                          +{stock.inward_qty} -{stock.outward_qty}
                        </span>
                      </div>
                      {alert === 'critical' && (
                        <p className="text-red-700 font-medium flex gap-1">
                          <AlertCircle className="w-3 h-3" /> Low Stock!
                        </p>
                      )}
                      {alert === 'warning' && (
                        <p className="text-yellow-700 font-medium flex gap-1">
                          <AlertCircle className="w-3 h-3" /> Low Soon
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
