'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Search, Flame } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

interface WeldingParam {
  id: string
  material: string
  thickness: string
  welding_type: string
  electrode_type: string
  voltage_min: number
  voltage_max: number
  current_min: number
  current_max: number
  gas_type: string
}

export default function WeldingParametersReference() {
  const { data, isLoading } = useSWR('/api/documents/master-data/welding', fetcher)
  const [searchTerm, setSearchTerm] = useState('')
  const [filterMaterial, setFilterMaterial] = useState('')

  const parameters = data?.parameters || []
  const materials = [...new Set(parameters.map(p => p.material).filter(Boolean))]
  
  const filtered = parameters.filter(p =>
    (p.material?.toLowerCase().includes(searchTerm.toLowerCase()) ||
     p.welding_type?.toLowerCase().includes(searchTerm.toLowerCase()) ||
     p.electrode_type?.toLowerCase().includes(searchTerm.toLowerCase())) &&
    (!filterMaterial || p.material === filterMaterial)
  )

  return (
    <div className="space-y-4">
      <div className="flex gap-2 flex-wrap">
        <div className="flex-1 min-w-48 relative">
          <Search className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search welding parameters..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <select
          value={filterMaterial}
          onChange={e => setFilterMaterial(e.target.value)}
          className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">All Materials</option>
          {materials.map(mat => (
            <option key={mat} value={mat}>{mat}</option>
          ))}
        </select>
        <div className="text-sm text-gray-600 px-4 py-2 bg-gray-50 rounded-lg border border-gray-300">
          {filtered.length} / {parameters.length}
        </div>
      </div>

      {isLoading ? (
        <div className="text-center py-8 text-gray-500">Loading parameters...</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-4 py-3 text-left font-semibold text-gray-900">Material</th>
                <th className="px-4 py-3 text-left font-semibold text-gray-900">Thickness</th>
                <th className="px-4 py-3 text-left font-semibold text-gray-900">Type</th>
                <th className="px-4 py-3 text-left font-semibold text-gray-900">Voltage</th>
                <th className="px-4 py-3 text-left font-semibold text-gray-900">Current</th>
                <th className="px-4 py-3 text-left font-semibold text-gray-900">Gas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {filtered.map(param => (
                <tr key={param.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-gray-900 font-medium">{param.material}</td>
                  <td className="px-4 py-3 text-gray-600">{param.thickness}</td>
                  <td className="px-4 py-3 text-gray-600">{param.welding_type}</td>
                  <td className="px-4 py-3 text-gray-600">{param.voltage_min}-{param.voltage_max}V</td>
                  <td className="px-4 py-3 text-gray-600">{param.current_min}-{param.current_max}A</td>
                  <td className="px-4 py-3 text-gray-600">{param.gas_type}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
