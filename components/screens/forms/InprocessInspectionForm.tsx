'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Save, RotateCcw, AlertCircle } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

export default function InprocessInspectionForm() {
  const { data, mutate } = useSWR('/api/documents/inspections/inprocess', fetcher)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [form, setForm] = useState({
    inspection_number: `PI-${Date.now().toString().slice(-6)}`,
    inspection_date: new Date().toISOString().split('T')[0],
    order_number: '',
    operation_stage: '',
    samples_checked: 0,
    samples_passed: 0,
    samples_failed: 0,
    corrective_action: '',
    inspector_name: '',
    inspection_status: 'in_progress',
    sign_off_date: '',
    remarks: '',
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.order_number.trim() || !form.operation_stage.trim()) {
      setMessage({ type: 'error', text: 'Order and Operation Stage are required' })
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/documents/inspections/inprocess', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (res.ok) {
        setMessage({ type: 'success', text: 'Inspection submitted successfully' })
        mutate()
        setForm({
          inspection_number: `PI-${Date.now().toString().slice(-6)}`,
          inspection_date: new Date().toISOString().split('T')[0],
          order_number: '',
          operation_stage: '',
          samples_checked: 0,
          samples_passed: 0,
          samples_failed: 0,
          corrective_action: '',
          inspector_name: '',
          inspection_status: 'in_progress',
          sign_off_date: '',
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
          <h3 className="text-lg font-semibold text-gray-900 mb-4">In-Process Inspection Report</h3>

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
              <h4 className="font-medium text-gray-900">Order Information</h4>
              <input
                type="text"
                placeholder="Order Number"
                value={form.order_number}
                onChange={e => setForm({ ...form, order_number: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="text"
                placeholder="Operation Stage (e.g., Cutting, Assembly, Testing)"
                value={form.operation_stage}
                onChange={e => setForm({ ...form, operation_stage: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Sampling Results</h4>
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm text-gray-700 mb-1">Samples Checked</label>
                  <input
                    type="number"
                    value={form.samples_checked}
                    onChange={e => setForm({ ...form, samples_checked: parseInt(e.target.value) })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm text-gray-700 mb-1">Passed</label>
                  <input
                    type="number"
                    value={form.samples_passed}
                    onChange={e => setForm({ ...form, samples_passed: parseInt(e.target.value) })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm text-gray-700 mb-1">Failed</label>
                  <input
                    type="number"
                    value={form.samples_failed}
                    onChange={e => setForm({ ...form, samples_failed: parseInt(e.target.value) })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Inspection Status</h4>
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
                <option value="hold">On Hold</option>
              </select>
              <textarea
                placeholder="Defects Found & Corrective Actions..."
                value={form.corrective_action}
                onChange={e => setForm({ ...form, corrective_action: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
              <input
                type="date"
                placeholder="Sign-off Date"
                value={form.sign_off_date}
                onChange={e => setForm({ ...form, sign_off_date: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <textarea
                placeholder="Additional Remarks..."
                value={form.remarks}
                onChange={e => setForm({ ...form, remarks: e.target.value })}
                rows={2}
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
                <p className="text-xs text-gray-600">{insp.order_number}</p>
                <p className="text-xs text-gray-600">{insp.operation_stage}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
