'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Search, FileText, CheckCircle } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

interface Procedure {
  id: string
  procedure_code: string
  procedure_title: string
  procedure_type: string
  test_scope: string
  acceptance_criteria: string
  revision_number: number
  last_reviewed_date: string
  approved_by: string
  status: string
}

export default function TestProceduresReference() {
  const { data, isLoading } = useSWR('/api/documents/testing/procedures', fetcher)
  const [searchTerm, setSearchTerm] = useState('')

  const procedures = data?.procedures || []
  const filtered = procedures.filter(p =>
    p.procedure_title?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.procedure_code?.toLowerCase().includes(searchTerm.toLowerCase())
  )

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search procedures..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="text-sm text-gray-600 px-4 py-2 bg-gray-50 rounded-lg border border-gray-300">
          {filtered.length} / {procedures.length}
        </div>
      </div>

      {isLoading ? (
        <div className="text-center py-8 text-gray-500">Loading procedures...</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map(proc => (
            <Card key={proc.id} className={`p-4 hover:shadow-lg transition ${
              proc.status === 'active' ? 'border-l-4 border-l-green-500' : 'border-l-4 border-l-gray-400'
            }`}>
              <div className="flex gap-3">
                <FileText className="w-5 h-5 flex-shrink-0 mt-1 text-blue-600" />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900">{proc.procedure_code}</p>
                  <p className="text-sm text-gray-600 truncate">{proc.procedure_title}</p>
                  <div className="mt-2 space-y-1 text-xs text-gray-600">
                    <p>Type: {proc.procedure_type}</p>
                    <p>Rev: {proc.revision_number}</p>
                  </div>
                  {proc.test_scope && (
                    <div className="mt-2 pt-2 border-t border-gray-200">
                      <p className="text-xs font-medium text-gray-700">Scope:</p>
                      <p className="text-xs text-gray-600 line-clamp-2">{proc.test_scope}</p>
                    </div>
                  )}
                  {proc.acceptance_criteria && (
                    <div className="mt-1">
                      <p className="text-xs font-medium text-gray-700">Acceptance:</p>
                      <p className="text-xs text-gray-600 line-clamp-2">{proc.acceptance_criteria}</p>
                    </div>
                  )}
                  <div className="mt-2 flex items-center justify-between">
                    <p className="text-xs text-gray-600">
                      Reviewed: {proc.last_reviewed_date}
                    </p>
                    {proc.status === 'active' && (
                      <CheckCircle className="w-3 h-3 text-green-600" />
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
