'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Search, Users } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

interface Supplier {
  id: string
  supplier_name: string
  supplier_code: string
  contact_person: string
  email: string
  phone: string
  category: string
  status: string
}

export default function SuppliersReference() {
  const { data, isLoading } = useSWR('/api/documents/master-data/suppliers', fetcher)
  const [searchTerm, setSearchTerm] = useState('')

  const suppliers = data?.suppliers || []
  const filtered = suppliers.filter(s =>
    s.supplier_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    s.supplier_code?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    s.contact_person?.toLowerCase().includes(searchTerm.toLowerCase())
  )

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search suppliers..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="text-sm text-gray-600 px-4 py-2 bg-gray-50 rounded-lg border border-gray-300">
          {filtered.length} / {suppliers.length}
        </div>
      </div>

      {isLoading ? (
        <div className="text-center py-8 text-gray-500">Loading suppliers...</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map(supplier => (
            <Card key={supplier.id} className="p-4 hover:shadow-lg transition">
              <div className="flex gap-3">
                <Users className="w-5 h-5 text-purple-600 flex-shrink-0 mt-1" />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900 truncate">{supplier.supplier_name}</p>
                  <p className="text-sm text-gray-600">{supplier.supplier_code}</p>
                  <div className="mt-2 space-y-1 text-xs text-gray-600">
                    {supplier.contact_person && <p>{supplier.contact_person}</p>}
                    {supplier.email && <p>{supplier.email}</p>}
                    {supplier.phone && <p>{supplier.phone}</p>}
                  </div>
                  {supplier.category && (
                    <span className="inline-block mt-2 text-xs bg-purple-100 text-purple-800 px-2 py-1 rounded">
                      {supplier.category}
                    </span>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
