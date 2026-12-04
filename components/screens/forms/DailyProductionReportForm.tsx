'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Save, RotateCcw, AlertCircle } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

export default function DailyProductionReportForm() {
  const { data, mutate } = useSWR('/api/documents/production-reports', fetcher)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [form, setForm] = useState({
    report_date: new Date().toISOString().split('T')[0],
    order_number: '',
    product_name: '',
    planned_quantity: 0,
    actual_quantity: 0,
    production_status: 'in_progress',
    shift: 'A',
    machine_details: '',
    operator_name: '',
    quality_status: 'pending',
    remarks: '',
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.order_number.trim() || !form.product_name.trim()) {
      setMessage({ type: 'error', text: 'Order and Product name are required' })
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/documents/production-reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (res.ok) {
        setMessage({ type: 'success', text: 'Report submitted successfully' })
        mutate()
        setForm({
          report_date: new Date().toISOString().split('T')[0],
          order_number: '',
          product_name: '',
          planned_quantity: 0,
          actual_quantity: 0,
          production_status: 'in_progress',
          shift: 'A',
          machine_details: '',
          operator_name: '',
          quality_status: 'pending',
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
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Daily Production Report</h3>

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
                  type="date"
                  value={form.report_date}
                  onChange={e => setForm({ ...form, report_date: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <select
                  value={form.shift}
                  onChange={e => setForm({ ...form, shift: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="A">Shift A</option>
                  <option value="B">Shift B</option>
                  <option value="C">Shift C</option>
                </select>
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
                placeholder="Product Name"
                value={form.product_name}
                onChange={e => setForm({ ...form, product_name: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Production Data</h4>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm text-gray-700 mb-1">Planned Quantity</label>
                  <input
                    type="number"
                    value={form.planned_quantity}
                    onChange={e => setForm({ ...form, planned_quantity: parseInt(e.target.value) })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm text-gray-700 mb-1">Actual Quantity</label>
                  <input
                    type="number"
                    value={form.actual_quantity}
                    onChange={e => setForm({ ...form, actual_quantity: parseInt(e.target.value) })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Production Details</h4>
              <input
                type="text"
                placeholder="Operator Name"
                value={form.operator_name}
                onChange={e => setForm({ ...form, operator_name: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="text"
                placeholder="Machine Details"
                value={form.machine_details}
                onChange={e => setForm({ ...form, machine_details: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <select
                value={form.production_status}
                onChange={e => setForm({ ...form, production_status: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
                <option value="on_hold">On Hold</option>
              </select>
              <select
                value={form.quality_status}
                onChange={e => setForm({ ...form, quality_status: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="pending">Pending QC</option>
                <option value="passed">QC Passed</option>
                <option value="failed">QC Failed</option>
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
                {loading ? 'Saving...' : 'Submit Report'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setForm({
                    report_date: new Date().toISOString().split('T')[0],
                    order_number: '',
                    product_name: '',
                    planned_quantity: 0,
                    actual_quantity: 0,
                    production_status: 'in_progress',
                    shift: 'A',
                    machine_details: '',
                    operator_name: '',
                    quality_status: 'pending',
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
          <h3 className="font-semibold text-gray-900 mb-4">Recent Reports</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {data?.reports?.slice(0, 10).map((report: any) => (
              <div key={report.id} className="p-2 bg-gray-50 rounded border border-gray-200 text-sm">
                <p className="font-medium text-gray-900">{report.order_number}</p>
                <p className="text-xs text-gray-600">{report.report_date}</p>
                <p className="text-xs text-gray-600">{report.actual_quantity}/{report.planned_quantity}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
