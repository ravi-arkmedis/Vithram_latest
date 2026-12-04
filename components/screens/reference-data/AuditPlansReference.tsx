'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Search, CheckCircle } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

interface AuditPlan {
  id: string
  supplier_name: string
  audit_date: string
  planned_date: string
  audit_type: string
  auditor: string
  objective: string
  status: string
}

export default function AuditPlansReference() {
  const { data, isLoading } = useSWR('/api/documents/master-data/audit-plans', fetcher)
  const [searchTerm, setSearchTerm] = useState('')

  const plans = data?.plans || []
  const filtered = plans.filter(p =>
    p.supplier_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.auditor?.toLowerCase().includes(searchTerm.toLowerCase())
  )

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search audit plans..."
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
        <div className="text-center py-8 text-gray-500">Loading audit plans...</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map(plan => (
            <Card key={plan.id} className="p-4 hover:shadow-lg transition">
              <div className="flex gap-3">
                <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0 mt-1" />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900">{plan.supplier_name}</p>
                  <p className="text-sm text-gray-600">{plan.audit_type} Audit</p>
                  <div className="mt-2 space-y-1 text-xs text-gray-600">
                    {plan.planned_date && <p>Planned: {plan.planned_date}</p>}
                    {plan.audit_date && <p>Actual: {plan.audit_date}</p>}
                    {plan.auditor && <p>Auditor: {plan.auditor}</p>}
                  </div>
                  <div className="mt-2 flex gap-2">
                    {plan.audit_type && (
                      <span className="text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded">
                        {plan.audit_type}
                      </span>
                    )}
                    {plan.status && (
                      <span className={`text-xs px-2 py-1 rounded ${
                        plan.status === 'Completed'
                          ? 'bg-green-100 text-green-800'
                          : plan.status === 'Planned'
                          ? 'bg-yellow-100 text-yellow-800'
                          : 'bg-gray-100 text-gray-800'
                      }`}>
                        {plan.status}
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
