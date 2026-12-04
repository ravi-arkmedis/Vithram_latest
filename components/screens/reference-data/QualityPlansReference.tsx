'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Search, FileCheck } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

interface QualityPlan {
  id: string
  plan_number: string
  product_code: string
  product_name: string
  plan_date: string
  acceptance_criteria: string
  approved_by: string
}

export default function QualityPlansReference() {
  const { data, isLoading } = useSWR('/api/documents/master-data/quality-plans', fetcher)
  const [searchTerm, setSearchTerm] = useState('')

  const plans = data?.plans || []
  const filtered = plans.filter(p =>
    p.product_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.product_code?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.plan_number?.toLowerCase().includes(searchTerm.toLowerCase())
  )

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search quality plans..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="text-sm text-gray-600 px-4 py-2 bg-gray-50 rounded-lg border border-gray-300">
          {filtered.length} / {plans.length}
        </div>
      </div>

      {isLoading ? (
        <div className="text-center py-8 text-gray-500">Loading quality plans...</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map(plan => (
            <Card key={plan.id} className="p-4 hover:shadow-lg transition">
              <div className="flex gap-3">
                <FileCheck className="w-5 h-5 text-blue-600 flex-shrink-0 mt-1" />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900 truncate">{plan.product_name}</p>
                  <p className="text-sm text-gray-600">{plan.plan_number}</p>
                  <div className="mt-2 space-y-1 text-xs text-gray-600">
                    {plan.product_code && <p>Code: {plan.product_code}</p>}
                    {plan.plan_date && <p>Date: {plan.plan_date}</p>}
                    {plan.approved_by && <p>Approved by: {plan.approved_by}</p>}
                  </div>
                  {plan.acceptance_criteria && (
                    <p className="mt-2 text-xs bg-blue-50 p-2 rounded border border-blue-200 text-blue-900">
                      {plan.acceptance_criteria.substring(0, 80)}...
                    </p>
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
