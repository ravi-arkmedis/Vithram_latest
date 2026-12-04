'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Save, RotateCcw, AlertCircle } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

export default function InternalNCForm() {
  const { data, mutate } = useSWR('/api/documents/testing/internal-nc', fetcher)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [form, setForm] = useState({
    nc_number: `NC-${Date.now().toString().slice(-6)}`,
    nc_date: new Date().toISOString().split('T')[0],
    test_report_reference: '',
    product_affected: '',
    batch_number: '',
    non_conformance_description: '',
    severity_level: 'medium',
    root_cause_analysis: '',
    corrective_action: '',
    responsible_person: '',
    target_completion_date: '',
    actual_completion_date: '',
    verification_status: 'pending',
    verified_by: '',
    closure_date: '',
    remarks: '',
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.non_conformance_description.trim()) {
      setMessage({ type: 'error', text: 'Non-conformance description is required' })
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/documents/testing/internal-nc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (res.ok) {
        setMessage({ type: 'success', text: 'Internal NC recorded successfully' })
        mutate()
        setForm({
          nc_number: `NC-${Date.now().toString().slice(-6)}`,
          nc_date: new Date().toISOString().split('T')[0],
          test_report_reference: '',
          product_affected: '',
          batch_number: '',
          non_conformance_description: '',
          severity_level: 'medium',
          root_cause_analysis: '',
          corrective_action: '',
          responsible_person: '',
          target_completion_date: '',
          actual_completion_date: '',
          verification_status: 'pending',
          verified_by: '',
          closure_date: '',
          remarks: '',
        })
      } else {
        setMessage({ type: 'error', text: 'Failed to record internal NC' })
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
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Internal Non-Conformance Register</h3>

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
              <h4 className="font-medium text-gray-900">NC Details</h4>
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder="NC Number"
                  value={form.nc_number}
                  disabled
                  className="px-3 py-2 border border-gray-300 rounded-lg bg-gray-50 text-gray-600"
                />
                <input
                  type="date"
                  value={form.nc_date}
                  onChange={e => setForm({ ...form, nc_date: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <input
                type="text"
                placeholder="Test Report Reference"
                value={form.test_report_reference}
                onChange={e => setForm({ ...form, test_report_reference: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Product & Issue</h4>
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder="Product Affected"
                  value={form.product_affected}
                  onChange={e => setForm({ ...form, product_affected: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <input
                  type="text"
                  placeholder="Batch Number"
                  value={form.batch_number}
                  onChange={e => setForm({ ...form, batch_number: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <textarea
                placeholder="Non-Conformance Description..."
                value={form.non_conformance_description}
                onChange={e => setForm({ ...form, non_conformance_description: e.target.value })}
                rows={3}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
              <select
                value={form.severity_level}
                onChange={e => setForm({ ...form, severity_level: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="low">Low Severity</option>
                <option value="medium">Medium Severity</option>
                <option value="high">High Severity</option>
                <option value="critical">Critical Severity</option>
              </select>
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Root Cause & Corrective Action</h4>
              <textarea
                placeholder="Root Cause Analysis..."
                value={form.root_cause_analysis}
                onChange={e => setForm({ ...form, root_cause_analysis: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
              <textarea
                placeholder="Corrective Action..."
                value={form.corrective_action}
                onChange={e => setForm({ ...form, corrective_action: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
              <input
                type="text"
                placeholder="Responsible Person"
                value={form.responsible_person}
                onChange={e => setForm({ ...form, responsible_person: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Closure & Verification</h4>
              <input
                type="date"
                placeholder="Target Completion Date"
                value={form.target_completion_date}
                onChange={e => setForm({ ...form, target_completion_date: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="date"
                placeholder="Actual Completion Date"
                value={form.actual_completion_date}
                onChange={e => setForm({ ...form, actual_completion_date: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <select
                value={form.verification_status}
                onChange={e => setForm({ ...form, verification_status: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="pending">Pending Verification</option>
                <option value="verified">Verified</option>
                <option value="rejected">Rejected</option>
              </select>
              <input
                type="text"
                placeholder="Verified By"
                value={form.verified_by}
                onChange={e => setForm({ ...form, verified_by: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="date"
                placeholder="Closure Date"
                value={form.closure_date}
                onChange={e => setForm({ ...form, closure_date: e.target.value })}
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
                {loading ? 'Saving...' : 'Record NC'}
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
          <h3 className="font-semibold text-gray-900 mb-4">Recent NCs</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {data?.records?.slice(0, 10).map((nc: any) => (
              <div key={nc.id} className="p-2 bg-gray-50 rounded border border-gray-200 text-sm">
                <p className="font-medium text-gray-900">{nc.nc_number}</p>
                <p className="text-xs text-gray-600">{nc.product_affected}</p>
                <p className={`text-xs font-medium ${
                  nc.severity_level === 'critical'
                    ? 'text-red-700'
                    : nc.severity_level === 'high'
                    ? 'text-orange-700'
                    : 'text-yellow-700'
                }`}>
                  {nc.severity_level.toUpperCase()}
                </p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
