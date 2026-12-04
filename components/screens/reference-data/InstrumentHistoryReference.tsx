'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Search, Gauge, AlertTriangle } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

interface Instrument {
  id: string
  instrument_code: string
  instrument_name: string
  instrument_type: string
  manufacturer: string
  model: string
  serial_number: string
  measurement_range: string
  accuracy: string
  last_calibration_date: string
  next_calibration_due: string
  calibration_frequency: string
  calibration_status: string
  location: string
  custodian: string
}

export default function InstrumentHistoryReference() {
  const { data, isLoading } = useSWR('/api/documents/master-data/instrument-history', fetcher)
  const [searchTerm, setSearchTerm] = useState('')

  const instruments = data?.instruments || []
  const filtered = instruments.filter(i =>
    i.instrument_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    i.instrument_code?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    i.manufacturer?.toLowerCase().includes(searchTerm.toLowerCase())
  )

  const getCalibrationStatus = (status: string, dueDate: string) => {
    if (status === 'calibrated' && dueDate) {
      const due = new Date(dueDate)
      const today = new Date()
      if (due < today) return 'overdue'
      const daysLeft = Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
      if (daysLeft <= 30) return 'warning'
    }
    return status
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search instruments..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="text-sm text-gray-600 px-4 py-2 bg-gray-50 rounded-lg border border-gray-300">
          {filtered.length} / {instruments.length}
        </div>
      </div>

      {isLoading ? (
        <div className="text-center py-8 text-gray-500">Loading instruments...</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map(instrument => {
            const calibStatus = getCalibrationStatus(
              instrument.calibration_status,
              instrument.next_calibration_due
            )
            return (
              <Card key={instrument.id} className="p-4 hover:shadow-lg transition">
                <div className="flex gap-3">
                  <Gauge className="w-5 h-5 text-blue-600 flex-shrink-0 mt-1" />
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-gray-900 truncate">{instrument.instrument_name}</p>
                    <p className="text-sm text-gray-600">{instrument.instrument_code}</p>
                    <div className="mt-2 space-y-1 text-xs text-gray-600">
                      {instrument.manufacturer && (
                        <p>{instrument.manufacturer} {instrument.model}</p>
                      )}
                      {instrument.serial_number && <p>S/N: {instrument.serial_number}</p>}
                      {instrument.location && <p>Location: {instrument.location}</p>}
                      {instrument.custodian && <p>Custodian: {instrument.custodian}</p>}
                    </div>
                    <div className="mt-3 space-y-1 text-xs">
                      {instrument.last_calibration_date && (
                        <p className="text-gray-600">Last: {instrument.last_calibration_date}</p>
                      )}
                      {instrument.next_calibration_due && (
                        <p
                          className={`font-medium ${
                            calibStatus === 'overdue'
                              ? 'text-red-700'
                              : calibStatus === 'warning'
                              ? 'text-yellow-700'
                              : 'text-green-700'
                          }`}
                        >
                          {calibStatus === 'overdue' && (
                            <span className="inline-flex gap-1">
                              <AlertTriangle className="w-3 h-3" /> Overdue: {instrument.next_calibration_due}
                            </span>
                          )}
                          {calibStatus === 'warning' && `Due: ${instrument.next_calibration_due}`}
                          {calibStatus === 'calibrated' && `Valid: ${instrument.next_calibration_due}`}
                        </p>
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
