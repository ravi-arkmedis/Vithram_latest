'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Search, BookOpen } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

interface Instruction {
  id: string
  instruction_number: string
  title: string
  process_name: string
  department: string
  version: string
}

export default function WorkInstructionsReference() {
  const { data, isLoading } = useSWR('/api/documents/master-data/instructions', fetcher)
  const [searchTerm, setSearchTerm] = useState('')

  const instructions = data?.instructions || []
  const filtered = instructions.filter(i =>
    i.title?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    i.instruction_number?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    i.process_name?.toLowerCase().includes(searchTerm.toLowerCase())
  )

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search instructions..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="text-sm text-gray-600 px-4 py-2 bg-gray-50 rounded-lg border border-gray-300">
          {filtered.length} / {instructions.length}
        </div>
      </div>

      {isLoading ? (
        <div className="text-center py-8 text-gray-500">Loading instructions...</div>
      ) : (
        <div className="space-y-2">
          {filtered.map(instruction => (
            <Card key={instruction.id} className="p-4 hover:shadow-md transition">
              <div className="flex gap-3">
                <BookOpen className="w-5 h-5 text-purple-600 flex-shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900">{instruction.title}</p>
                  <p className="text-sm text-gray-600">{instruction.instruction_number}</p>
                  <div className="mt-2 flex gap-2">
                    {instruction.process_name && (
                      <span className="text-xs bg-purple-100 text-purple-800 px-2 py-1 rounded">
                        {instruction.process_name}
                      </span>
                    )}
                    {instruction.version && (
                      <span className="text-xs bg-gray-100 text-gray-800 px-2 py-1 rounded">
                        v{instruction.version}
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
