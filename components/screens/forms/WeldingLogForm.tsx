'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Save, RotateCcw, AlertCircle } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

export default function WeldingLogForm() {
  const { data, mutate } = useSWR('/api/documents/welding-logs', fetcher)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [form, setForm] = useState({
    log_number: `WL-${Date.now().toString().slice(-6)}`,
    log_date: new Date().toISOString().split('T')[0],
    order_number: '',
    welder_name: '',
    welding_type: '',
    material: '',
    voltage: 0,
    current: 0,
    travel_speed: '',
    quantity_completed: 0,
    quality_check_result: 'pending',
    remarks: '',
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.order_number.trim() || !form.welder_name.trim()) {
      setMessage({ type: 'error', text: 'Order and Welder name are required' })
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/documents/welding-logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (res.ok) {
        setMessage({ type: 'success', text: 'Welding log submitted successfully' })
        mutate()
        setForm({
          log_number: `WL-${Date.now().toString().slice(-6)}`,
          log_date: new Date().toISOString().split('T')[0],
          order_number: '',
          welder_name: '',
          welding_type: '',
          material: '',
          voltage: 0,
          current: 0,
          travel_speed: '',
          quantity_completed: 0,
          quality_check_result: 'pending',
          remarks: '',
        })
      } else {
        setMessage({ type: 'error', text: 'Failed to submit log' })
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
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Welding Log Sheet</h3>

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
              <h4 className="font-medium text-gray-900">Log Details</h4>
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder="Log Number"
                  value={form.log_number}
                  disabled
                  className="px-3 py-2 border border-gray-300 rounded-lg bg-gray-50 text-gray-600"
                />
                <input
                  type="date"
                  value={form.log_date}
                  onChange={e => setForm({ ...form, log_date: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Order & Welder Information</h4>
              <input
                type="text"
                placeholder="Order Number"
                value={form.order_number}
                onChange={e => setForm({ ...form, order_number: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="text"
                placeholder="Welder Name"
                value={form.welder_name}
                onChange={e => setForm({ ...form, welder_name: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Welding Parameters</h4>
              <input
                type="text"
                placeholder="Material"
                value={form.material}
                onChange={e => setForm({ ...form, material: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="text"
                placeholder="Welding Type"
                value={form.welding_type}
                onChange={e => setForm({ ...form, welding_type: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <div className="grid grid-cols-3 gap-4">
                <input
                  type="number"
                  placeholder="Voltage (V)"
                  step="0.1"
                  value={form.voltage}
                  onChange={e => setForm({ ...form, voltage: parseFloat(e.target.value) })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <input
                  type="number"
                  placeholder="Current (A)"
                  step="0.1"
                  value={form.current}
                  onChange={e => setForm({ ...form, current: parseFloat(e.target.value) })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <input
                  type="text"
                  placeholder="Travel Speed"
                  value={form.travel_speed}
                  onChange={e => setForm({ ...form, travel_speed: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Results</h4>
              <input
                type="number"
                placeholder="Quantity Completed"
                value={form.quantity_completed}
                onChange={e => setForm({ ...form, quantity_completed: parseInt(e.target.value) })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <select
                value={form.quality_check_result}
                onChange={e => setForm({ ...form, quality_check_result: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="pending">Pending QC</option>
                <option value="passed">Passed</option>
                <option value="failed">Failed</option>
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
                {loading ? 'Saving...' : 'Submit Log'}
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
          <h3 className="font-semibold text-gray-900 mb-4">Recent Logs</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {data?.logs?.slice(0, 10).map((log: any) => (
              <div key={log.id} className="p-2 bg-gray-50 rounded border border-gray-200 text-sm">
                <p className="font-medium text-gray-900">{log.log_number}</p>
                <p className="text-xs text-gray-600">{log.welder_name}</p>
                <p className="text-xs text-gray-600">{log.log_date}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
