'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Search, Clock, AlertTriangle } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

interface ShelfLifeItem {
  id: string
  item_code: string
  item_name: string
  category: string
  manufacturer: string
  expiry_date: string
  shelf_life_months: number
  quantity_on_hand: number
  unit_of_measure: string
  location: string
  retest_frequency: string
  last_retest_date: string
  status: string
}

export default function ShelfLifeItemsReference() {
  const { data, isLoading } = useSWR('/api/documents/storage/shelf-life', fetcher)
  const [searchTerm, setSearchTerm] = useState('')

  const items = data?.items || []
  const filtered = items.filter(i =>
    i.item_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    i.item_code?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    i.category?.toLowerCase().includes(searchTerm.toLowerCase())
  )

  const getExpiryStatus = (expiryDate: string) => {
    if (!expiryDate) return 'unknown'
    const expiry = new Date(expiryDate)
    const today = new Date()
    const daysLeft = Math.ceil((expiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
    
    if (daysLeft < 0) return 'expired'
    if (daysLeft < 30) return 'expiring'
    if (daysLeft < 90) return 'warning'
    return 'good'
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search shelf-life items..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="text-sm text-gray-600 px-4 py-2 bg-gray-50 rounded-lg border border-gray-300">
          {filtered.length} / {items.length}
        </div>
      </div>

      {isLoading ? (
        <div className="text-center py-8 text-gray-500">Loading shelf-life items...</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map(item => {
            const expiryStatus = getExpiryStatus(item.expiry_date)
            return (
              <Card key={item.id} className={`p-4 hover:shadow-lg transition ${
                expiryStatus === 'expired'
                  ? 'bg-red-50 border border-red-200'
                  : expiryStatus === 'expiring'
                  ? 'bg-orange-50 border border-orange-200'
                  : expiryStatus === 'warning'
                  ? 'bg-yellow-50 border border-yellow-200'
                  : ''
              }`}>
                <div className="flex gap-3">
                  <Clock className={`w-5 h-5 flex-shrink-0 mt-1 ${
                    expiryStatus === 'expired'
                      ? 'text-red-600'
                      : expiryStatus === 'expiring'
                      ? 'text-orange-600'
                      : expiryStatus === 'warning'
                      ? 'text-yellow-600'
                      : 'text-green-600'
                  }`} />
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-gray-900 truncate">{item.item_name}</p>
                    <p className="text-sm text-gray-600">{item.item_code} • {item.category}</p>
                    <div className="mt-2 space-y-1 text-xs text-gray-600">
                      {item.manufacturer && <p>Mfg: {item.manufacturer}</p>}
                      {item.shelf_life_months && <p>Shelf Life: {item.shelf_life_months} months</p>}
                      <p>Qty: {item.quantity_on_hand} {item.unit_of_measure}</p>
                      {item.location && <p>Location: {item.location}</p>}
                    </div>
                    <div className="mt-3 pt-2 border-t border-gray-300 space-y-1">
                      {item.expiry_date && (
                        <div>
                          <p className="text-xs text-gray-600">Expiry:</p>
                          <p className={`text-sm font-medium ${
                            expiryStatus === 'expired'
                              ? 'text-red-700'
                              : expiryStatus === 'expiring'
                              ? 'text-orange-700'
                              : expiryStatus === 'warning'
                              ? 'text-yellow-700'
                              : 'text-green-700'
                          }`}>
                            {item.expiry_date}
                          </p>
                        </div>
                      )}
                      {item.last_retest_date && (
                        <p className="text-xs text-gray-600">Last Retest: {item.last_retest_date}</p>
                      )}
                      {expiryStatus === 'expired' && (
                        <p className="text-xs text-red-700 flex gap-1 font-medium">
                          <AlertTriangle className="w-3 h-3" /> Expired - Remove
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
