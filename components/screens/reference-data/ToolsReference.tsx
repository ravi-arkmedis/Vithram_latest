'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Search, Wrench } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

interface Tool {
  id: string
  s_no: number
  tool_name: string
  tool_code: string
  tool_type: string
  machine_type: string
  manufacturer: string
}

export default function ToolsReference() {
  const { data, isLoading } = useSWR('/api/documents/master-data/tools', fetcher)
  const [searchTerm, setSearchTerm] = useState('')
  const [filterType, setFilterType] = useState('')

  const tools = data?.tools || []
  const toolTypes = [...new Set(tools.map(t => t.tool_type).filter(Boolean))]
  
  const filtered = tools.filter(t =>
    (t.tool_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
     t.tool_code?.toLowerCase().includes(searchTerm.toLowerCase()) ||
     t.machine_type?.toLowerCase().includes(searchTerm.toLowerCase())) &&
    (!filterType || t.tool_type === filterType)
  )

  return (
    <div className="space-y-4">
      <div className="flex gap-2 flex-wrap">
        <div className="flex-1 min-w-48 relative">
          <Search className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search tools..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <select
          value={filterType}
          onChange={e => setFilterType(e.target.value)}
          className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">All Types</option>
          {toolTypes.map(type => (
            <option key={type} value={type}>{type}</option>
          ))}
        </select>
        <div className="text-sm text-gray-600 px-4 py-2 bg-gray-50 rounded-lg border border-gray-300">
          {filtered.length} / {tools.length}
        </div>
      </div>

      {isLoading ? (
        <div className="text-center py-8 text-gray-500">Loading tools...</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map(tool => (
            <Card key={tool.id} className="p-4 hover:shadow-lg transition">
              <div className="flex gap-3">
                <Wrench className="w-5 h-5 text-orange-600 flex-shrink-0 mt-1" />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900 truncate">{tool.tool_name}</p>
                  <p className="text-sm text-gray-600">{tool.tool_code}</p>
                  <div className="mt-2 space-y-1 text-xs text-gray-600">
                    {tool.tool_type && <p><span className="font-medium">Type:</span> {tool.tool_type}</p>}
                    {tool.machine_type && <p><span className="font-medium">Machine:</span> {tool.machine_type}</p>}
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
