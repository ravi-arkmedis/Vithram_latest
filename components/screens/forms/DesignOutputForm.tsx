'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Save, RotateCcw, AlertCircle } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

export default function DesignOutputForm() {
  const { data, mutate } = useSWR('/api/documents/design/outputs', fetcher)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [form, setForm] = useState({
    output_number: `OUT-${Date.now().toString().slice(-6)}`,
    output_date: new Date().toISOString().split('T')[0],
    project_number: '',
    design_drawings_list: '',
    design_specifications: '',
    bill_of_materials: '',
    manufacturing_process_notes: '',
    testing_requirements: '',
    design_changes_incorporated: '',
    output_status: 'draft',
    reviewed_by: '',
    review_date: '',
    approved_by: '',
    approval_date: '',
    remarks: '',
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.design_specifications.trim()) {
      setMessage({ type: 'error', text: 'Design specifications are required' })
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/documents/design/outputs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (res.ok) {
        setMessage({ type: 'success', text: 'Design output recorded successfully' })
        mutate()
        setForm({
          output_number: `OUT-${Date.now().toString().slice(-6)}`,
          output_date: new Date().toISOString().split('T')[0],
          project_number: '',
          design_drawings_list: '',
          design_specifications: '',
          bill_of_materials: '',
          manufacturing_process_notes: '',
          testing_requirements: '',
          design_changes_incorporated: '',
          output_status: 'draft',
          reviewed_by: '',
          review_date: '',
          approved_by: '',
          approval_date: '',
          remarks: '',
        })
      } else {
        setMessage({ type: 'error', text: 'Failed to record design output' })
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
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Design & Development Output</h3>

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
              <h4 className="font-medium text-gray-900">Output Details</h4>
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder="Output Number"
                  value={form.output_number}
                  disabled
                  className="px-3 py-2 border border-gray-300 rounded-lg bg-gray-50 text-gray-600"
                />
                <input
                  type="date"
                  value={form.output_date}
                  onChange={e => setForm({ ...form, output_date: e.target.value })}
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
              <h4 className="font-medium text-gray-900">Design Outputs</h4>
              <textarea
                placeholder="Design Drawings List..."
                value={form.design_drawings_list}
                onChange={e => setForm({ ...form, design_drawings_list: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
              <textarea
                placeholder="Design Specifications..."
                value={form.design_specifications}
                onChange={e => setForm({ ...form, design_specifications: e.target.value })}
                rows={3}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
              <textarea
                placeholder="Bill of Materials..."
                value={form.bill_of_materials}
                onChange={e => setForm({ ...form, bill_of_materials: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Manufacturing & Testing</h4>
              <textarea
                placeholder="Manufacturing Process Notes..."
                value={form.manufacturing_process_notes}
                onChange={e => setForm({ ...form, manufacturing_process_notes: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
              <textarea
                placeholder="Testing Requirements..."
                value={form.testing_requirements}
                onChange={e => setForm({ ...form, testing_requirements: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
              <textarea
                placeholder="Design Changes Incorporated..."
                value={form.design_changes_incorporated}
                onChange={e => setForm({ ...form, design_changes_incorporated: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Review & Approval</h4>
              <select
                value={form.output_status}
                onChange={e => setForm({ ...form, output_status: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="draft">Draft</option>
                <option value="under_review">Under Review</option>
                <option value="approved">Approved</option>
              </select>
              <input
                type="text"
                placeholder="Reviewed By"
                value={form.reviewed_by}
                onChange={e => setForm({ ...form, reviewed_by: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="date"
                value={form.review_date}
                onChange={e => setForm({ ...form, review_date: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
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
                {loading ? 'Saving...' : 'Record Output'}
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
          <h3 className="font-semibold text-gray-900 mb-4">Recent Outputs</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {data?.outputs?.slice(0, 10).map((out: any) => (
              <div key={out.id} className="p-2 bg-gray-50 rounded border border-gray-200 text-sm">
                <p className="font-medium text-gray-900">{out.output_number}</p>
                <p className="text-xs text-gray-600">Proj: {out.project_number}</p>
                <p className={`text-xs font-medium ${out.output_status === 'approved' ? 'text-green-700' : 'text-blue-700'}`}>
                  {out.output_status.replace('_', ' ').toUpperCase()}
                </p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
