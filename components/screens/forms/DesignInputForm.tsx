'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Save, RotateCcw, AlertCircle } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

export default function DesignInputForm() {
  const { data, mutate } = useSWR('/api/documents/design/inputs', fetcher)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [form, setForm] = useState({
    input_number: `INP-${Date.now().toString().slice(-6)}`,
    input_date: new Date().toISOString().split('T')[0],
    project_number: '',
    functional_requirements: '',
    performance_specifications: '',
    compliance_standards: '',
    customer_requirements: '',
    input_source: 'customer',
    approved_by: '',
    approval_date: '',
    status: 'pending_approval',
    remarks: '',
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.functional_requirements.trim() || !form.performance_specifications.trim()) {
      setMessage({ type: 'error', text: 'Functional requirements and specifications are required' })
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/documents/design/inputs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (res.ok) {
        setMessage({ type: 'success', text: 'Design input recorded successfully' })
        mutate()
        setForm({
          input_number: `INP-${Date.now().toString().slice(-6)}`,
          input_date: new Date().toISOString().split('T')[0],
          project_number: '',
          functional_requirements: '',
          performance_specifications: '',
          compliance_standards: '',
          customer_requirements: '',
          input_source: 'customer',
          approved_by: '',
          approval_date: '',
          status: 'pending_approval',
          remarks: '',
        })
      } else {
        setMessage({ type: 'error', text: 'Failed to record design input' })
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
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Design & Development Inputs</h3>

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
              <h4 className="font-medium text-gray-900">Input Details</h4>
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder="Input Number"
                  value={form.input_number}
                  disabled
                  className="px-3 py-2 border border-gray-300 rounded-lg bg-gray-50 text-gray-600"
                />
                <input
                  type="date"
                  value={form.input_date}
                  onChange={e => setForm({ ...form, input_date: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <input
                type="text"
                placeholder="Project Number"
                value={form.project_number}
                onChange={e => setForm({ ...form, project_number: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Requirements</h4>
              <textarea
                placeholder="Functional Requirements..."
                value={form.functional_requirements}
                onChange={e => setForm({ ...form, functional_requirements: e.target.value })}
                rows={3}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
              <textarea
                placeholder="Performance Specifications..."
                value={form.performance_specifications}
                onChange={e => setForm({ ...form, performance_specifications: e.target.value })}
                rows={3}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Standards & Customer Requirements</h4>
              <textarea
                placeholder="Compliance Standards (ISO, IEC, etc)..."
                value={form.compliance_standards}
                onChange={e => setForm({ ...form, compliance_standards: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
              <textarea
                placeholder="Customer Requirements..."
                value={form.customer_requirements}
                onChange={e => setForm({ ...form, customer_requirements: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
              <select
                value={form.input_source}
                onChange={e => setForm({ ...form, input_source: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="customer">Customer</option>
                <option value="internal">Internal</option>
                <option value="regulatory">Regulatory</option>
                <option value="market">Market Analysis</option>
              </select>
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Approval</h4>
              <select
                value={form.status}
                onChange={e => setForm({ ...form, status: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="pending_approval">Pending Approval</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </select>
              <input
                type="text"
                placeholder="Approved By"
                value={form.approved_by}
                onChange={e => setForm({ ...form, approved_by: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="date"
                value={form.approval_date}
                onChange={e => setForm({ ...form, approval_date: e.target.value })}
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
                {loading ? 'Saving...' : 'Record Input'}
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
          <h3 className="font-semibold text-gray-900 mb-4">Recent Inputs</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {data?.inputs?.slice(0, 10).map((inp: any) => (
              <div key={inp.id} className="p-2 bg-gray-50 rounded border border-gray-200 text-sm">
                <p className="font-medium text-gray-900">{inp.input_number}</p>
                <p className="text-xs text-gray-600">Proj: {inp.project_number}</p>
                <p className={`text-xs font-medium ${inp.status === 'approved' ? 'text-green-700' : 'text-yellow-700'}`}>
                  {inp.status.replace('_', ' ').toUpperCase()}
                </p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
