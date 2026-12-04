'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Search, GitBranch } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

interface Process {
  id: string
  s_no: number
  process_name: string
  process_code: string
  description: string
  flowchart_path: string
}

export default function ProcessesReference() {
  const { data, isLoading } = useSWR('/api/documents/master-data/processes', fetcher)
  const [searchTerm, setSearchTerm] = useState('')

  const processes = data?.processes || []
  const filtered = processes.filter(p =>
    p.process_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.process_code?.toLowerCase().includes(searchTerm.toLowerCase())
  )

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search processes..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="text-sm text-gray-600 px-4 py-2 bg-gray-50 rounded-lg border border-gray-300">
          {filtered.length} / {processes.length}
        </div>
      </div>

      {isLoading ? (
        <div className="text-center py-8 text-gray-500">Loading processes...</div>
      ) : (
        <div className="space-y-2">
          {filtered.map(process => (
            <Card key={process.id} className="p-4 hover:shadow-md transition">
              <div className="flex gap-3">
                <GitBranch className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900">{process.process_name}</p>
                  <p className="text-sm text-gray-600">{process.process_code}</p>
                  {process.description && (
                    <p className="text-xs text-gray-500 mt-1">{process.description}</p>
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
