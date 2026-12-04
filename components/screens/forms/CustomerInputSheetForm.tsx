'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Save, RotateCcw } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

export default function CustomerInputSheetForm() {
  const [formData, setFormData] = useState({
    customerName: '',
    projectName: '',
    machineSize: '',
    colors: [] as string[],
    cycleTime: '',
    conveyor: false,
    dataLogger: false,
    pcIntegration: false,
    deliveryTimeline: new Date().toISOString().split('T')[0],
    specialInstructions: '',
  })

  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const { data: records } = useSWR('/api/documents/customer-input-sheets', fetcher)

  const colorOptions = ['Red', 'Blue', 'Green', 'Yellow', 'Black', 'White', 'Gray', 'Silver']

  const handleColorToggle = (color: string) => {
    setFormData(prev => ({
      ...prev,
      colors: prev.colors.includes(color)
        ? prev.colors.filter(c => c !== color)
        : [...prev.colors, color]
    }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await fetch('/api/documents/customer-input-sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      })
      if (res.ok) {
        setMessage('Input sheet saved successfully!')
        setFormData({
          customerName: '',
          projectName: '',
          machineSize: '',
          colors: [],
          cycleTime: '',
          conveyor: false,
          dataLogger: false,
          pcIntegration: false,
          deliveryTimeline: new Date().toISOString().split('T')[0],
          specialInstructions: '',
        })
        setTimeout(() => setMessage(''), 3000)
      }
    } catch {
      setMessage('Error saving input sheet')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2">
        <Card className="p-6">
          <form onSubmit={handleSubmit} className="space-y-6">
            {message && (
              <div className="p-3 bg-green-50 border border-green-200 rounded text-sm text-green-700">
                {message}
              </div>
            )}

            {/* Project Information */}
            <div className="border-b pb-4">
              <h3 className="font-semibold text-slate-900 mb-4">Project Information</h3>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Customer Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.customerName}
                    onChange={(e) => setFormData({ ...formData, customerName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Project Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.projectName}
                    onChange={(e) => setFormData({ ...formData, projectName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            </div>

            {/* Technical Requirements */}
            <div className="border-b pb-4">
              <h3 className="font-semibold text-slate-900 mb-4">Technical Requirements</h3>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Machine Size</label>
                    <input
                      type="text"
                      value={formData.machineSize}
                      onChange={(e) => setFormData({ ...formData, machineSize: e.target.value })}
                      placeholder="e.g., Large, Medium, Small"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Cycle Time (seconds)</label>
                    <input
                      type="number"
                      value={formData.cycleTime}
                      onChange={(e) => setFormData({ ...formData, cycleTime: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">Colors Needed</label>
                  <div className="grid grid-cols-4 gap-2">
                    {colorOptions.map(color => (
                      <button
                        key={color}
                        type="button"
                        onClick={() => handleColorToggle(color)}
                        className={`px-3 py-2 rounded text-sm font-medium transition ${
                          formData.colors.includes(color)
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {color}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Options */}
            <div className="border-b pb-4">
              <h3 className="font-semibold text-slate-900 mb-4">Features & Options</h3>
              <div className="space-y-3">
                {[
                  { key: 'conveyor', label: 'Conveyor' },
                  { key: 'dataLogger', label: 'Data Logger' },
                  { key: 'pcIntegration', label: 'PC Integration' },
                ].map(item => (
                  <label key={item.key} className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData[item.key as keyof typeof formData] as boolean}
                      onChange={(e) => setFormData({ ...formData, [item.key]: e.target.checked })}
                      className="w-4 h-4 rounded border-slate-300"
                    />
                    <span className="text-sm font-medium text-slate-700">{item.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Timeline & Notes */}
            <div>
              <h3 className="font-semibold text-slate-900 mb-4">Delivery & Special Instructions</h3>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Delivery Timeline</label>
                  <input
                    type="date"
                    value={formData.deliveryTimeline}
                    onChange={(e) => setFormData({ ...formData, deliveryTimeline: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Special Instructions</label>
                  <textarea
                    value={formData.specialInstructions}
                    onChange={(e) => setFormData({ ...formData, specialInstructions: e.target.value })}
                    rows={4}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Any special requirements or instructions"
                  />
                </div>
              </div>
            </div>

            <div className="flex gap-3 pt-4">
              <Button type="submit" disabled={loading} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white gap-2">
                <Save className="w-4 h-4" />
                {loading ? 'Saving...' : 'Save Input Sheet'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setFormData({
                  customerName: '',
                  projectName: '',
                  machineSize: '',
                  colors: [],
                  cycleTime: '',
                  conveyor: false,
                  dataLogger: false,
                  pcIntegration: false,
                  deliveryTimeline: new Date().toISOString().split('T')[0],
                  specialInstructions: '',
                })}
                className="gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                Clear
              </Button>
            </div>
          </form>
        </Card>
      </div>

      <div className="lg:col-span-1">
        <Card className="p-6">
          <h3 className="font-semibold text-slate-900 mb-4">Recent Sheets</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {records?.data?.slice(0, 10).map((record: any, idx: number) => (
              <div key={idx} className="p-3 bg-slate-50 border border-slate-200 rounded text-sm hover:bg-blue-50 cursor-pointer">
                <p className="font-medium text-slate-900 truncate">{record.projectName}</p>
                <p className="text-xs text-slate-600">{record.customerName}</p>
              </div>
            ))}
            {!records?.data || records.data.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">No sheets yet</p>
            )}
          </div>
        </Card>
      </div>
    </div>
  )
}
