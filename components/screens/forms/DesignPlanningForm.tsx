'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Save, RotateCcw, AlertCircle } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

export default function DesignPlanningForm() {
  const { data, mutate } = useSWR('/api/documents/design/planning', fetcher)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [form, setForm] = useState({
    project_number: `PROJ-${Date.now().toString().slice(-6)}`,
    project_name: '',
    product_description: '',
    planned_start_date: new Date().toISOString().split('T')[0],
    planned_completion_date: '',
    design_scope: '',
    design_standards: '',
    design_team_members: '',
    design_reviews_planned: 1,
    design_verification_planned: true,
    design_validation_planned: true,
    responsible_engineer: '',
    status: 'planned',
    remarks: '',
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.project_name.trim() || !form.planned_completion_date) {
      setMessage({ type: 'error', text: 'Project name and completion date are required' })
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/documents/design/planning', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (res.ok) {
        setMessage({ type: 'success', text: 'Design plan created successfully' })
        mutate()
        setForm({
          project_number: `PROJ-${Date.now().toString().slice(-6)}`,
          project_name: '',
          product_description: '',
          planned_start_date: new Date().toISOString().split('T')[0],
          planned_completion_date: '',
          design_scope: '',
          design_standards: '',
          design_team_members: '',
          design_reviews_planned: 1,
          design_verification_planned: true,
          design_validation_planned: true,
          responsible_engineer: '',
          status: 'planned',
          remarks: '',
        })
      } else {
        setMessage({ type: 'error', text: 'Failed to create design plan' })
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
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Design & Development Planning</h3>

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
              <h4 className="font-medium text-gray-900">Project Details</h4>
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder="Project Number"
                  value={form.project_number}
                  disabled
                  className="px-3 py-2 border border-gray-300 rounded-lg bg-gray-50 text-gray-600"
                />
                <select
                  value={form.status}
                  onChange={e => setForm({ ...form, status: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="planned">Planned</option>
                  <option value="in_progress">In Progress</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
              <input
                type="text"
                placeholder="Project Name"
                value={form.project_name}
                onChange={e => setForm({ ...form, project_name: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <textarea
                placeholder="Product Description"
                value={form.product_description}
                onChange={e => setForm({ ...form, product_description: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Design Schedule</h4>
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="date"
                  value={form.planned_start_date}
                  onChange={e => setForm({ ...form, planned_start_date: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <input
                  type="date"
                  value={form.planned_completion_date}
                  onChange={e => setForm({ ...form, planned_completion_date: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Design Scope & Standards</h4>
              <textarea
                placeholder="Design Scope..."
                value={form.design_scope}
                onChange={e => setForm({ ...form, design_scope: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
              <textarea
                placeholder="Design Standards (e.g., ISO standards, regulations)..."
                value={form.design_standards}
                onChange={e => setForm({ ...form, design_standards: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Design Team & Reviews</h4>
              <input
                type="text"
                placeholder="Responsible Engineer"
                value={form.responsible_engineer}
                onChange={e => setForm({ ...form, responsible_engineer: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <textarea
                placeholder="Design Team Members..."
                value={form.design_team_members}
                onChange={e => setForm({ ...form, design_team_members: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
              <input
                type="number"
                placeholder="Number of Design Reviews Planned"
                value={form.design_reviews_planned}
                onChange={e => setForm({ ...form, design_reviews_planned: parseInt(e.target.value) })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Planning Checkpoints</h4>
              <div className="space-y-2">
                <label className="flex gap-2">
                  <input
                    type="checkbox"
                    checked={form.design_verification_planned}
                    onChange={e => setForm({ ...form, design_verification_planned: e.target.checked })}
                    className="mt-1"
                  />
                  <span className="text-sm text-gray-700">Design Verification Planned</span>
                </label>
                <label className="flex gap-2">
                  <input
                    type="checkbox"
                    checked={form.design_validation_planned}
                    onChange={e => setForm({ ...form, design_validation_planned: e.target.checked })}
                    className="mt-1"
                  />
                  <span className="text-sm text-gray-700">Design Validation Planned</span>
                </label>
              </div>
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
                {loading ? 'Saving...' : 'Create Plan'}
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
          <h3 className="font-semibold text-gray-900 mb-4">Recent Plans</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {data?.plans?.slice(0, 10).map((plan: any) => (
              <div key={plan.id} className="p-2 bg-gray-50 rounded border border-gray-200 text-sm">
                <p className="font-medium text-gray-900">{plan.project_number}</p>
                <p className="text-xs text-gray-600 truncate">{plan.project_name}</p>
                <p className={`text-xs font-medium ${plan.status === 'completed' ? 'text-green-700' : plan.status === 'in_progress' ? 'text-blue-700' : 'text-gray-700'}`}>
                  {plan.status.replace('_', ' ').toUpperCase()}
                </p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
