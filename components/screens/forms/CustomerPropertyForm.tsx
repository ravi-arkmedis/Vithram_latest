'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Save, RotateCcw, AlertCircle } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

export default function CustomerPropertyForm() {
  const { data, mutate } = useSWR('/api/documents/storage/customer-property', fetcher)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [form, setForm] = useState({
    property_number: `CP-${Date.now().toString().slice(-6)}`,
    customer_name: '',
    component_description: '',
    quantity: 0,
    unit_of_measure: 'pcs',
    received_date: new Date().toISOString().split('T')[0],
    job_order_number: '',
    location_in_store: '',
    custodian: '',
    condition_on_receipt: 'good',
    return_status: 'in_store',
    return_date: '',
    remarks: '',
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.customer_name.trim() || !form.component_description.trim()) {
      setMessage({ type: 'error', text: 'Customer name and component description are required' })
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/documents/storage/customer-property', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (res.ok) {
        setMessage({ type: 'success', text: 'Customer property registered successfully' })
        mutate()
        setForm({
          property_number: `CP-${Date.now().toString().slice(-6)}`,
          customer_name: '',
          component_description: '',
          quantity: 0,
          unit_of_measure: 'pcs',
          received_date: new Date().toISOString().split('T')[0],
          job_order_number: '',
          location_in_store: '',
          custodian: '',
          condition_on_receipt: 'good',
          return_status: 'in_store',
          return_date: '',
          remarks: '',
        })
      } else {
        setMessage({ type: 'error', text: 'Failed to register property' })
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
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Customer Property Register</h3>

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
              <h4 className="font-medium text-gray-900">Property Details</h4>
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder="Property Number"
                  value={form.property_number}
                  disabled
                  className="px-3 py-2 border border-gray-300 rounded-lg bg-gray-50 text-gray-600"
                />
                <input
                  type="date"
                  value={form.received_date}
                  onChange={e => setForm({ ...form, received_date: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Customer & Component</h4>
              <input
                type="text"
                placeholder="Customer Name"
                value={form.customer_name}
                onChange={e => setForm({ ...form, customer_name: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <textarea
                placeholder="Component Description"
                value={form.component_description}
                onChange={e => setForm({ ...form, component_description: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
              <input
                type="text"
                placeholder="Job Order Number"
                value={form.job_order_number}
                onChange={e => setForm({ ...form, job_order_number: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Inventory & Storage</h4>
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
                  <option value="set">Set</option>
                </select>
              </div>
              <input
                type="text"
                placeholder="Location in Store"
                value={form.location_in_store}
                onChange={e => setForm({ ...form, location_in_store: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="text"
                placeholder="Custodian"
                value={form.custodian}
                onChange={e => setForm({ ...form, custodian: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Condition & Status</h4>
              <select
                value={form.condition_on_receipt}
                onChange={e => setForm({ ...form, condition_on_receipt: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="good">Good</option>
                <option value="damaged">Damaged</option>
                <option value="incomplete">Incomplete</option>
                <option value="contaminated">Contaminated</option>
              </select>
              <select
                value={form.return_status}
                onChange={e => setForm({ ...form, return_status: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="in_store">In Store</option>
                <option value="in_process">In Process</option>
                <option value="returned">Returned</option>
              </select>
              <input
                type="date"
                placeholder="Return Date"
                value={form.return_date}
                onChange={e => setForm({ ...form, return_date: e.target.value })}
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
                {loading ? 'Saving...' : 'Register Property'}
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
          <h3 className="font-semibold text-gray-900 mb-4">Recent Properties</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {data?.properties?.slice(0, 10).map((prop: any) => (
              <div key={prop.id} className="p-2 bg-gray-50 rounded border border-gray-200 text-sm">
                <p className="font-medium text-gray-900">{prop.property_number}</p>
                <p className="text-xs text-gray-600">{prop.customer_name}</p>
                <p className={`text-xs font-medium ${prop.return_status === 'in_store' ? 'text-blue-700' : 'text-green-700'}`}>
                  {prop.return_status.replace('_', ' ').toUpperCase()}
                </p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
