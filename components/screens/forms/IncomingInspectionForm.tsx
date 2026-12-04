'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Save, RotateCcw, AlertCircle } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

export default function IncomingInspectionForm() {
  const { data, mutate } = useSWR('/api/documents/inspections/incoming', fetcher)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [form, setForm] = useState({
    inspection_number: `II-${Date.now().toString().slice(-6)}`,
    inspection_date: new Date().toISOString().split('T')[0],
    supplier_name: '',
    material_received: '',
    quantity_received: 0,
    quantity_accepted: 0,
    quantity_rejected: 0,
    inspector_name: '',
    inspection_status: 'in_progress',
    acceptance_decision: 'pending',
    remarks: '',
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.supplier_name.trim() || !form.material_received.trim()) {
      setMessage({ type: 'error', text: 'Supplier and Material are required' })
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/documents/inspections/incoming', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (res.ok) {
        setMessage({ type: 'success', text: 'Inspection submitted successfully' })
        mutate()
        setForm({
          inspection_number: `II-${Date.now().toString().slice(-6)}`,
          inspection_date: new Date().toISOString().split('T')[0],
          supplier_name: '',
          material_received: '',
          quantity_received: 0,
          quantity_accepted: 0,
          quantity_rejected: 0,
          inspector_name: '',
          inspection_status: 'in_progress',
          acceptance_decision: 'pending',
          remarks: '',
        })
      } else {
        setMessage({ type: 'error', text: 'Failed to submit inspection' })
      }
    } catch (err) {
      setMessage({ type: 'error', text: 'Error submitting form' })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2">
        <Card className="p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Incoming Inspection Report</h3>

          {message && (
            <div
              className={`p-3 rounded-lg mb-4 flex gap-2 ${
                message.type === 'success'
                  ? 'bg-green-50 border border-green-200 text-green-800'
                  : 'bg-red-50 border border-red-200 text-red-800'
              }`}
            >
              <AlertCircle className="w-5 h-5 flex-shrink-0" />
              <span className="text-sm">{message.text}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Inspection Details</h4>
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder="Inspection Number"
                  value={form.inspection_number}
                  disabled
                  className="px-3 py-2 border border-gray-300 rounded-lg bg-gray-50 text-gray-600"
                />
                <input
                  type="date"
                  value={form.inspection_date}
                  onChange={e => setForm({ ...form, inspection_date: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Supplier & Material Information</h4>
              <input
                type="text"
                placeholder="Supplier Name"
                value={form.supplier_name}
                onChange={e => setForm({ ...form, supplier_name: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="text"
                placeholder="Material Received"
                value={form.material_received}
                onChange={e => setForm({ ...form, material_received: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Quantities</h4>
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm text-gray-700 mb-1">Received</label>
                  <input
                    type="number"
                    value={form.quantity_received}
                    onChange={e => setForm({ ...form, quantity_received: parseInt(e.target.value) })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm text-gray-700 mb-1">Accepted</label>
                  <input
                    type="number"
                    value={form.quantity_accepted}
                    onChange={e => setForm({ ...form, quantity_accepted: parseInt(e.target.value) })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm text-gray-700 mb-1">Rejected</label>
                  <input
                    type="number"
                    value={form.quantity_rejected}
                    onChange={e => setForm({ ...form, quantity_rejected: parseInt(e.target.value) })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Inspection Results</h4>
              <input
                type="text"
                placeholder="Inspector Name"
                value={form.inspector_name}
                onChange={e => setForm({ ...form, inspector_name: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <select
                value={form.inspection_status}
                onChange={e => setForm({ ...form, inspection_status: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
              </select>
              <select
                value={form.acceptance_decision}
                onChange={e => setForm({ ...form, acceptance_decision: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="pending">Pending Decision</option>
                <option value="accepted">Accepted</option>
                <option value="rejected">Rejected</option>
                <option value="conditional">Conditional Accept</option>
              </select>
              <textarea
                placeholder="Remarks / Defects Found..."
                value={form.remarks}
                onChange={e => setForm({ ...form, remarks: e.target.value })}
                rows={3}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
            </div>

            <div className="flex gap-2 pt-4 border-t">
              <Button type="submit" disabled={loading} className="gap-2">
                <Save className="w-4 h-4" />
                {loading ? 'Saving...' : 'Submit Inspection'}
              </Button>
              <Button type="button" variant="outline" className="gap-2">
                <RotateCcw className="w-4 h-4" />
                Clear
              </Button>
            </div>
          </form>
        </Card>
      </div>

      <div className="lg:col-span-1">
        <Card className="p-4">
          <h3 className="font-semibold text-gray-900 mb-4">Recent Inspections</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {data?.inspections?.slice(0, 10).map((insp: any) => (
              <div key={insp.id} className="p-2 bg-gray-50 rounded border border-gray-200 text-sm">
                <p className="font-medium text-gray-900">{insp.inspection_number}</p>
                <p className="text-xs text-gray-600">{insp.supplier_name}</p>
                <p className="text-xs text-gray-600">{insp.inspection_date}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
