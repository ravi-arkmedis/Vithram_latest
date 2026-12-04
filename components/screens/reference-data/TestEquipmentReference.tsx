'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Search, Wrench, AlertCircle, CheckCircle } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

interface Equipment {
  id: string
  equipment_code: string
  equipment_name: string
  equipment_type: string
  manufacturer: string
  model_number: string
  calibration_status: string
  last_calibration_date: string
  next_calibration_due: string
  location: string
  in_service: boolean
}

export default function TestEquipmentReference() {
  const { data, isLoading } = useSWR('/api/documents/testing/equipment', fetcher)
  const [searchTerm, setSearchTerm] = useState('')

  const equipment = data?.equipment || []
  const filtered = equipment.filter(e =>
    e.equipment_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    e.equipment_code?.toLowerCase().includes(searchTerm.toLowerCase())
  )

  const isCalibrationDue = (nextDate: string) => {
    if (!nextDate) return false
    const due = new Date(nextDate)
    const today = new Date()
    return due <= today
  }

  const daysUntilCalibration = (nextDate: string) => {
    if (!nextDate) return null
    const due = new Date(nextDate)
    const today = new Date()
    const days = Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
    return days
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search equipment..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="text-sm text-gray-600 px-4 py-2 bg-gray-50 rounded-lg border border-gray-300">
          {filtered.length} / {equipment.length}
        </div>
      </div>

      {isLoading ? (
        <div className="text-center py-8 text-gray-500">Loading equipment...</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map(eq => {
            const daysLeft = daysUntilCalibration(eq.next_calibration_due)
            const isDue = isCalibrationDue(eq.next_calibration_due)
            return (
              <Card key={eq.id} className={`p-4 hover:shadow-lg transition ${
                !eq.in_service
                  ? 'opacity-60 border-l-4 border-l-gray-400'
                  : isDue
                  ? 'border-l-4 border-l-red-500'
                  : daysLeft && daysLeft < 30
                  ? 'border-l-4 border-l-yellow-500'
                  : 'border-l-4 border-l-green-500'
              }`}>
                <div className="flex gap-3">
                  <Wrench className="w-5 h-5 flex-shrink-0 mt-1 text-gray-600" />
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-gray-900 truncate">{eq.equipment_name}</p>
                    <p className="text-sm text-gray-600">{eq.equipment_code}</p>
                    <div className="mt-2 space-y-1 text-xs text-gray-600">
                      <p>Type: {eq.equipment_type}</p>
                      <p>Model: {eq.model_number}</p>
                      {eq.location && <p>Location: {eq.location}</p>}
                    </div>
                    <div className="mt-3 pt-2 border-t border-gray-200 space-y-1">
                      <div className="flex items-center gap-1">
                        {eq.calibration_status === 'calibrated' ? (
                          <CheckCircle className="w-3 h-3 text-green-600" />
                        ) : (
                          <AlertCircle className="w-3 h-3 text-yellow-600" />
                        )}
                        <p className="text-xs font-medium text-gray-700">
                          {eq.calibration_status.toUpperCase()}
                        </p>
                      </div>
                      {eq.next_calibration_due && (
                        <p className={`text-xs ${
                          isDue
                            ? 'text-red-700 font-medium'
                            : daysLeft && daysLeft < 30
                            ? 'text-yellow-700'
                            : 'text-gray-600'
                        }`}>
                          Due: {eq.next_calibration_due}
                          {daysLeft ? ` (${daysLeft}d)` : ''}
                        </p>
                      )}
                      {!eq.in_service && (
                        <p className="text-xs text-gray-700 font-medium">Out of Service</p>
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
