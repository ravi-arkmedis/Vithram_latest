'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Save, RotateCcw, AlertCircle } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

export default function CorrectiveActionForm() {
  const { data, mutate } = useSWR('/api/documents/qc/corrective-actions', fetcher)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [form, setForm] = useState({
    car_number: `CAR-${Date.now().toString().slice(-6)}`,
    car_date: new Date().toISOString().split('T')[0],
    related_nc_number: '',
    root_cause: '',
    immediate_action: '',
    immediate_action_owner: '',
    corrective_action: '',
    corrective_action_owner: '',
    target_date: '',
    implementation_date: '',
    effectiveness_check: '',
    check_date: '',
    preventive_measures: '',
    status: 'open',
    closed_date: '',
    closed_by: '',
    remarks: '',
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.root_cause.trim() || !form.corrective_action.trim()) {
      setMessage({ type: 'error', text: 'Root Cause and Corrective Action are required' })
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/documents/qc/corrective-actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (res.ok) {
        setMessage({ type: 'success', text: 'CAR submitted successfully' })
        mutate()
        setForm({
          car_number: `CAR-${Date.now().toString().slice(-6)}`,
          car_date: new Date().toISOString().split('T')[0],
          related_nc_number: '',
          root_cause: '',
          immediate_action: '',
          immediate_action_owner: '',
          corrective_action: '',
          corrective_action_owner: '',
          target_date: '',
          implementation_date: '',
          effectiveness_check: '',
          check_date: '',
          preventive_measures: '',
          status: 'open',
          closed_date: '',
          closed_by: '',
          remarks: '',
        })
      } else {
        setMessage({ type: 'error', text: 'Failed to submit CAR' })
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
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Corrective Action Report (CAR)</h3>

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
              <h4 className="font-medium text-gray-900">CAR Details</h4>
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder="CAR Number"
                  value={form.car_number}
                  disabled
                  className="px-3 py-2 border border-gray-300 rounded-lg bg-gray-50 text-gray-600"
                />
                <input
                  type="date"
                  value={form.car_date}
                  onChange={e => setForm({ ...form, car_date: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <input
                type="text"
                placeholder="Related NC Number"
                value={form.related_nc_number}
                onChange={e => setForm({ ...form, related_nc_number: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Problem Analysis</h4>
              <textarea
                placeholder="Root Cause Analysis..."
                value={form.root_cause}
                onChange={e => setForm({ ...form, root_cause: e.target.value })}
                rows={3}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Immediate Action</h4>
              <textarea
                placeholder="Immediate Action..."
                value={form.immediate_action}
                onChange={e => setForm({ ...form, immediate_action: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
              <input
                type="text"
                placeholder="Owner"
                value={form.immediate_action_owner}
                onChange={e => setForm({ ...form, immediate_action_owner: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Corrective Action</h4>
              <textarea
                placeholder="Corrective Action..."
                value={form.corrective_action}
                onChange={e => setForm({ ...form, corrective_action: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
              <input
                type="text"
                placeholder="Owner"
                value={form.corrective_action_owner}
                onChange={e => setForm({ ...form, corrective_action_owner: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="date"
                placeholder="Target Date"
                value={form.target_date}
                onChange={e => setForm({ ...form, target_date: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Implementation & Verification</h4>
              <input
                type="date"
                placeholder="Implementation Date"
                value={form.implementation_date}
                onChange={e => setForm({ ...form, implementation_date: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <textarea
                placeholder="Effectiveness Check..."
                value={form.effectiveness_check}
                onChange={e => setForm({ ...form, effectiveness_check: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
              <input
                type="date"
                placeholder="Check Date"
                value={form.check_date}
                onChange={e => setForm({ ...form, check_date: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <textarea
                placeholder="Preventive Measures..."
                value={form.preventive_measures}
                onChange={e => setForm({ ...form, preventive_measures: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Status</h4>
              <select
                value={form.status}
                onChange={e => setForm({ ...form, status: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="open">Open</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
                <option value="closed">Closed</option>
              </select>
              <input
                type="date"
                placeholder="Closed Date"
                value={form.closed_date}
                onChange={e => setForm({ ...form, closed_date: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="text"
                placeholder="Closed By"
                value={form.closed_by}
                onChange={e => setForm({ ...form, closed_by: e.target.value })}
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
                {loading ? 'Saving...' : 'Submit CAR'}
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
          <h3 className="font-semibold text-gray-900 mb-4">Recent CARs</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {data?.records?.slice(0, 10).map((car: any) => (
              <div key={car.id} className="p-2 bg-gray-50 rounded border border-gray-200 text-sm">
                <p className="font-medium text-gray-900">{car.car_number}</p>
                <p className="text-xs text-gray-600">{car.status}</p>
                <p className="text-xs text-gray-600">{car.car_date}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
