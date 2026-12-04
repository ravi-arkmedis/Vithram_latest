'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Search, Package } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

interface Product {
  id: string
  s_no: number
  product_name: string
  product_code: string
  description: string
  category: string
  unit: string
}

export default function ProductsReference() {
  const { data, isLoading } = useSWR('/api/documents/master-data/products', fetcher)
  const [searchTerm, setSearchTerm] = useState('')

  const products = data?.products || []
  const filtered = products.filter(p => 
    p.product_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.product_code?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.category?.toLowerCase().includes(searchTerm.toLowerCase())
  )

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search products..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="text-sm text-gray-600 px-4 py-2 bg-gray-50 rounded-lg border border-gray-300">
          {filtered.length} / {products.length}
        </div>
      </div>

      {isLoading ? (
        <div className="text-center py-8 text-gray-500">Loading products...</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map(product => (
            <Card key={product.id} className="p-4 hover:shadow-lg transition">
              <div className="flex items-start gap-3">
                <Package className="w-5 h-5 text-blue-600 flex-shrink-0 mt-1" />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900 truncate">{product.product_name}</p>
                  <p className="text-sm text-gray-600">{product.product_code}</p>
                  <div className="mt-2 flex gap-2 flex-wrap">
                    {product.category && (
                      <span className="text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded">
                        {product.category}
                      </span>
                    )}
                    {product.unit && (
                      <span className="text-xs bg-gray-100 text-gray-800 px-2 py-1 rounded">
                        {product.unit}
                      </span>
                    )}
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
