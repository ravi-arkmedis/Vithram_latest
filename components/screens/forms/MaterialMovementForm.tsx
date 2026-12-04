'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Save, RotateCcw, AlertCircle } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

export default function MaterialMovementForm() {
  const { data, mutate } = useSWR('/api/documents/storage/materials', fetcher)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [form, setForm] = useState({
    movement_number: `MM-${Date.now().toString().slice(-6)}`,
    movement_date: new Date().toISOString().split('T')[0],
    movement_type: 'inward',
    material_code: '',
    material_name: '',
    quantity: 0,
    unit_of_measure: 'pcs',
    reference_document: '',
    reference_number: '',
    source_destination: '',
    received_by: '',
    verified_by: '',
    remarks: '',
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.material_name.trim() || !form.source_destination.trim()) {
      setMessage({ type: 'error', text: 'Material name and source/destination are required' })
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/documents/storage/materials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (res.ok) {
        setMessage({ type: 'success', text: 'Material movement recorded successfully' })
        mutate()
        setForm({
          movement_number: `MM-${Date.now().toString().slice(-6)}`,
          movement_date: new Date().toISOString().split('T')[0],
          movement_type: 'inward',
          material_code: '',
          material_name: '',
          quantity: 0,
          unit_of_measure: 'pcs',
          reference_document: '',
          reference_number: '',
          source_destination: '',
          received_by: '',
          verified_by: '',
          remarks: '',
        })
      } else {
        setMessage({ type: 'error', text: 'Failed to record movement' })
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
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Material Inward-Outward Register</h3>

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
              <h4 className="font-medium text-gray-900">Movement Details</h4>
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder="Movement Number"
                  value={form.movement_number}
                  disabled
                  className="px-3 py-2 border border-gray-300 rounded-lg bg-gray-50 text-gray-600"
                />
                <input
                  type="date"
                  value={form.movement_date}
                  onChange={e => setForm({ ...form, movement_date: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <select
                value={form.movement_type}
                onChange={e => setForm({ ...form, movement_type: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="inward">Inward</option>
                <option value="outward">Outward</option>
                <option value="return">Return</option>
                <option value="adjustment">Adjustment</option>
              </select>
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Material Information</h4>
              <input
                type="text"
                placeholder="Material Code"
                value={form.material_code}
                onChange={e => setForm({ ...form, material_code: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="text"
                placeholder="Material Name"
                value={form.material_name}
                onChange={e => setForm({ ...form, material_name: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="number"
                  placeholder="Quantity"
                  value={form.quantity}
                  onChange={e => setForm({ ...form, quantity: parseInt(e.target.value) })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <select
                  value={form.unit_of_measure}
                  onChange={e => setForm({ ...form, unit_of_measure: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="pcs">Pcs</option>
                  <option value="kg">Kg</option>
                  <option value="m">Meter</option>
                  <option value="l">Liter</option>
                  <option value="box">Box</option>
                </select>
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Reference & Routing</h4>
              <input
                type="text"
                placeholder="Reference Document (PO/DO/etc)"
                value={form.reference_document}
                onChange={e => setForm({ ...form, reference_document: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="text"
                placeholder="Reference Number"
                value={form.reference_number}
                onChange={e => setForm({ ...form, reference_number: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="text"
                placeholder="Source/Destination"
                value={form.source_destination}
                onChange={e => setForm({ ...form, source_destination: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Verification</h4>
              <input
                type="text"
                placeholder="Received By"
                value={form.received_by}
                onChange={e => setForm({ ...form, received_by: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="text"
                placeholder="Verified By"
                value={form.verified_by}
                onChange={e => setForm({ ...form, verified_by: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <textarea
                placeholder="Remarks..."
                value={form.remarks}
                onChange={e => setForm({ ...form, remarks: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
            </div>

            <div className="flex gap-2 pt-4 border-t">
              <Button type="submit" disabled={loading} className="gap-2">
                <Save className="w-4 h-4" />
                {loading ? 'Saving...' : 'Record Movement'}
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
          <h3 className="font-semibold text-gray-900 mb-4">Recent Movements</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {data?.movements?.slice(0, 10).map((mov: any) => (
              <div key={mov.id} className="p-2 bg-gray-50 rounded border border-gray-200 text-sm">
                <p className="font-medium text-gray-900">{mov.movement_number}</p>
                <p className="text-xs text-gray-600">{mov.material_name}</p>
                <p className={`text-xs font-medium ${mov.movement_type === 'inward' ? 'text-green-700' : 'text-red-700'}`}>
                  {mov.movement_type.toUpperCase()}: {mov.quantity} {mov.unit_of_measure}
                </p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
