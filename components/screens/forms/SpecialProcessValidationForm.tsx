'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Save, RotateCcw, AlertCircle } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

export default function SpecialProcessValidationForm() {
  const { data, mutate } = useSWR('/api/documents/special-process-validations', fetcher)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [form, setForm] = useState({
    validation_number: `SPV-${Date.now().toString().slice(-6)}`,
    validation_date: new Date().toISOString().split('T')[0],
    process_type: '',
    order_reference: '',
    test_results: '',
    approval_status: 'pending',
    approved_by: '',
    approval_date: '',
    remarks: '',
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.process_type.trim()) {
      setMessage({ type: 'error', text: 'Process type is required' })
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/documents/special-process-validations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (res.ok) {
        setMessage({ type: 'success', text: 'Validation report submitted successfully' })
        mutate()
        setForm({
          validation_number: `SPV-${Date.now().toString().slice(-6)}`,
          validation_date: new Date().toISOString().split('T')[0],
          process_type: '',
          order_reference: '',
          test_results: '',
          approval_status: 'pending',
          approved_by: '',
          approval_date: '',
          remarks: '',
        })
      } else {
        setMessage({ type: 'error', text: 'Failed to submit report' })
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
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Special Process Validation Report</h3>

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
              <h4 className="font-medium text-gray-900">Report Details</h4>
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder="Validation Number"
                  value={form.validation_number}
                  disabled
                  className="px-3 py-2 border border-gray-300 rounded-lg bg-gray-50 text-gray-600"
                />
                <input
                  type="date"
                  value={form.validation_date}
                  onChange={e => setForm({ ...form, validation_date: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Validation Information</h4>
              <input
                type="text"
                placeholder="Process Type (e.g., Welding, Heat Treatment)"
                value={form.process_type}
                onChange={e => setForm({ ...form, process_type: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="text"
                placeholder="Order Reference"
                value={form.order_reference}
                onChange={e => setForm({ ...form, order_reference: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Test Results & Criteria</h4>
              <textarea
                placeholder="Test Results and Observations..."
                value={form.test_results}
                onChange={e => setForm({ ...form, test_results: e.target.value })}
                rows={4}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Approval Details</h4>
              <select
                value={form.approval_status}
                onChange={e => setForm({ ...form, approval_status: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="pending">Pending Approval</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </select>
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder="Approved By"
                  value={form.approved_by}
                  onChange={e => setForm({ ...form, approved_by: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <input
                  type="date"
                  value={form.approval_date}
                  onChange={e => setForm({ ...form, approval_date: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <textarea
                placeholder="Additional Remarks..."
                value={form.remarks}
                onChange={e => setForm({ ...form, remarks: e.target.value })}
                rows={3}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
            </div>

            <div className="flex gap-2 pt-4 border-t">
              <Button type="submit" disabled={loading} className="gap-2">
                <Save className="w-4 h-4" />
                {loading ? 'Saving...' : 'Submit Report'}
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
          <h3 className="font-semibold text-gray-900 mb-4">Recent Reports</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {data?.validations?.slice(0, 10).map((val: any) => (
              <div key={val.id} className="p-2 bg-gray-50 rounded border border-gray-200 text-sm">
                <p className="font-medium text-gray-900">{val.validation_number}</p>
                <p className="text-xs text-gray-600">{val.process_type}</p>
                <p className="text-xs text-gray-600">{val.validation_date}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
