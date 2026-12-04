'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Save, RotateCcw, AlertCircle } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

export default function RouteCardForm() {
  const { data, mutate } = useSWR('/api/documents/route-cards', fetcher)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [form, setForm] = useState({
    route_card_number: `RC-${Date.now().toString().slice(-6)}`,
    order_number: '',
    product_code: '',
    product_name: '',
    routing_sequence: 1,
    operation_name: '',
    machine_required: '',
    estimated_time: 0,
    actual_time: 0,
    operator_assigned: '',
    status: 'pending',
    remarks: '',
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.order_number.trim() || !form.product_name.trim()) {
      setMessage({ type: 'error', text: 'Order and Product are required' })
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/documents/route-cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (res.ok) {
        setMessage({ type: 'success', text: 'Route card created successfully' })
        mutate()
        setForm({
          route_card_number: `RC-${Date.now().toString().slice(-6)}`,
          order_number: '',
          product_code: '',
          product_name: '',
          routing_sequence: 1,
          operation_name: '',
          machine_required: '',
          estimated_time: 0,
          actual_time: 0,
          operator_assigned: '',
          status: 'pending',
          remarks: '',
        })
      } else {
        setMessage({ type: 'error', text: 'Failed to create route card' })
      }
    } catch (err) {
      setMessage({ type: 'error', text: 'Error creating route card' })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2">
        <Card className="p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Route Card</h3>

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
              <h4 className="font-medium text-gray-900">Route Card Details</h4>
              <input
                type="text"
                placeholder="Route Card Number"
                value={form.route_card_number}
                disabled
                className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-gray-50 text-gray-600"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Order Information</h4>
              <input
                type="text"
                placeholder="Order Number"
                value={form.order_number}
                onChange={e => setForm({ ...form, order_number: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder="Product Code"
                  value={form.product_code}
                  onChange={e => setForm({ ...form, product_code: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <input
                  type="text"
                  placeholder="Product Name"
                  value={form.product_name}
                  onChange={e => setForm({ ...form, product_name: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Operation Details</h4>
              <input
                type="number"
                placeholder="Routing Sequence"
                value={form.routing_sequence}
                onChange={e => setForm({ ...form, routing_sequence: parseInt(e.target.value) })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="text"
                placeholder="Operation Name"
                value={form.operation_name}
                onChange={e => setForm({ ...form, operation_name: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="text"
                placeholder="Machine Required"
                value={form.machine_required}
                onChange={e => setForm({ ...form, machine_required: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="number"
                  placeholder="Estimated Time (hrs)"
                  step="0.5"
                  value={form.estimated_time}
                  onChange={e => setForm({ ...form, estimated_time: parseFloat(e.target.value) })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <input
                  type="number"
                  placeholder="Actual Time (hrs)"
                  step="0.5"
                  value={form.actual_time}
                  onChange={e => setForm({ ...form, actual_time: parseFloat(e.target.value) })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <input
                type="text"
                placeholder="Operator Assigned"
                value={form.operator_assigned}
                onChange={e => setForm({ ...form, operator_assigned: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <select
                value={form.status}
                onChange={e => setForm({ ...form, status: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="pending">Pending</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
              </select>
              <textarea
                placeholder="Remarks..."
                value={form.remarks}
                onChange={e => setForm({ ...form, remarks: e.target.value })}
                rows={3}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
            </div>

            <div className="flex gap-2 pt-4 border-t">
              <Button type="submit" disabled={loading} className="gap-2">
                <Save className="w-4 h-4" />
                {loading ? 'Creating...' : 'Create Route Card'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setForm({
                    route_card_number: `RC-${Date.now().toString().slice(-6)}`,
                    order_number: '',
                    product_code: '',
                    product_name: '',
                    routing_sequence: 1,
                    operation_name: '',
                    machine_required: '',
                    estimated_time: 0,
                    actual_time: 0,
                    operator_assigned: '',
                    status: 'pending',
                    remarks: '',
                  })
                }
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
        <Card className="p-4">
          <h3 className="font-semibold text-gray-900 mb-4">Recent Cards</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {data?.cards?.slice(0, 10).map((card: any) => (
              <div key={card.id} className="p-2 bg-gray-50 rounded border border-gray-200 text-sm">
                <p className="font-medium text-gray-900">{card.route_card_number}</p>
                <p className="text-xs text-gray-600">{card.product_name}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
