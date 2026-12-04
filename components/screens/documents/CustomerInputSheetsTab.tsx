'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Edit2, Trash2, Eye, Download } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

interface CustomerInputSheet {
  id: string
  order_id?: string
  customer_name: string
  project_no: string
  project_description: string
  committed_delivery_date: string
  expected_delivery_date: string
  location_of_delivery: string
  status: string
  created_at: string
}

export default function CustomerInputSheetsTab() {
  const { data, isLoading, error } = useSWR('/api/documents/customer-input-sheets', fetcher, { revalidateOnFocus: false })
  const sheets: CustomerInputSheet[] = data?.sheets ?? []
  const [showForm, setShowForm] = useState(false)
  const [formData, setFormData] = useState({
    customerName: '',
    projectNo: '',
    projectDescription: '',
    committedDeliveryDate: '',
    expectedDeliveryDate: '',
    locationOfDelivery: '',
    machineSize: '',
    colorsRequired: '',
    processSequence: '',
    cycleTime: '',
    conveyorRequired: false,
    fixturesRequired: false,
    dataLoggerRequired: false,
    safetyFencing: false,
    doorLocks: false,
    safetyMats: false,
    emergencyScanner: false,
    noiseRequirements: '',
    lightingRequirements: '',
    remoteControlRequired: false,
    pcIntegrationRequired: false,
    otherRequirements: '',
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await fetch('/api/documents/customer-input-sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      })
      setShowForm(false)
      setFormData({
        customerName: '',
        projectNo: '',
        projectDescription: '',
        committedDeliveryDate: '',
        expectedDeliveryDate: '',
        locationOfDelivery: '',
        machineSize: '',
        colorsRequired: '',
        processSequence: '',
        cycleTime: '',
        conveyorRequired: false,
        fixturesRequired: false,
        dataLoggerRequired: false,
        safetyFencing: false,
        doorLocks: false,
        safetyMats: false,
        emergencyScanner: false,
        noiseRequirements: '',
        lightingRequirements: '',
        remoteControlRequired: false,
        pcIntegrationRequired: false,
        otherRequirements: '',
      })
    } catch (err) {
      console.error('[v0] Failed to save:', err)
    }
  }

  if (error) return (
    <Card className="p-6 text-center text-red-600">
      Failed to load customer input sheets
    </Card>
  )

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <p className="text-sm text-slate-600">Total Forms: <strong>{sheets.length}</strong></p>
        </div>
        <Button onClick={() => setShowForm(!showForm)} className="gap-2">
          {showForm ? 'Cancel' : '+ Create New Form'}
        </Button>
      </div>

      {/* Create Form Modal */}
      {showForm && (
        <Card className="p-6 bg-blue-50 border-2 border-blue-200">
          <h3 className="text-lg font-semibold text-slate-900 mb-4">Create Customer Input Sheet</h3>
          <form onSubmit={handleSubmit} className="space-y-4 max-h-96 overflow-y-auto">
            {/* Basic Info */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Customer Name *</label>
                <input
                  type="text"
                  required
                  value={formData.customerName}
                  onChange={e => setFormData({ ...formData, customerName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="Customer name"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Project No *</label>
                <input
                  type="text"
                  required
                  value={formData.projectNo}
                  onChange={e => setFormData({ ...formData, projectNo: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="Project number"
                />
              </div>
            </div>

            {/* Dates */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Committed Delivery Date</label>
                <input
                  type="date"
                  value={formData.committedDeliveryDate}
                  onChange={e => setFormData({ ...formData, committedDeliveryDate: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Expected Delivery Date</label>
                <input
                  type="date"
                  value={formData.expectedDeliveryDate}
                  onChange={e => setFormData({ ...formData, expectedDeliveryDate: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* Technical */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Machine Size</label>
                <input
                  type="text"
                  value={formData.machineSize}
                  onChange={e => setFormData({ ...formData, machineSize: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="Dimensions"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Colors Required</label>
                <input
                  type="text"
                  value={formData.colorsRequired}
                  onChange={e => setFormData({ ...formData, colorsRequired: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="Colors"
                />
              </div>
            </div>

            {/* Checkboxes */}
            <div className="grid grid-cols-3 gap-3">
              {['Conveyor', 'Fixtures', 'Data Logger', 'Safety Fencing', 'Door Locks', 'Safety Mats'].map(label => (
                <label key={label} className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={formData[`${label.replace(/\s+/g, '')}Required` as keyof typeof formData] as boolean}
                    onChange={e => {
                      const key = `${label.replace(/\s+/g, '')}Required`
                      setFormData({ ...formData, [key]: e.target.checked })
                    }}
                    className="w-4 h-4 rounded border-slate-300"
                  />
                  {label}
                </label>
              ))}
            </div>

            {/* Notes */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Other Requirements</label>
              <textarea
                value={formData.otherRequirements}
                onChange={e => setFormData({ ...formData, otherRequirements: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Additional notes"
                rows={2}
              />
            </div>

            {/* Submit */}
            <div className="flex gap-2 pt-2">
              <Button type="submit" className="bg-blue-600">Save Form</Button>
              <Button type="button" onClick={() => setShowForm(false)} variant="outline">Cancel</Button>
            </div>
          </form>
        </Card>
      )}

      {/* Forms List */}
      {isLoading ? (
        <Card className="p-6">
          <div className="space-y-3">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="h-20 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        </Card>
      ) : sheets.length === 0 ? (
        <Card className="p-6 text-center text-slate-500">
          <p>No customer input sheets yet</p>
          <p className="text-sm mt-1">Create a new form to get started</p>
        </Card>
      ) : (
        <div className="grid gap-4">
          {sheets.map(sheet => (
            <Card key={sheet.id} className="p-4 hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-2">
                    <h4 className="font-semibold text-slate-900">{sheet.customer_name}</h4>
                    <span className="inline-flex text-xs font-medium px-2 py-1 rounded bg-slate-100 text-slate-700">
                      {sheet.status}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600">Project: {sheet.project_no}</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Created: {new Date(sheet.created_at).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button className="p-2 text-slate-400 hover:text-blue-600 transition-colors">
                    <Eye className="w-4 h-4" />
                  </button>
                  <button className="p-2 text-slate-400 hover:text-slate-600 transition-colors">
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button className="p-2 text-slate-400 hover:text-red-600 transition-colors">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Info Banner */}
      <Card className="p-4 bg-blue-50 border border-blue-100">
        <p className="text-sm text-blue-900">
          <strong>Note:</strong> Create new customer input sheets to capture detailed requirements for each project. These can be linked to orders later.
        </p>
      </Card>
    </div>
  )
}
