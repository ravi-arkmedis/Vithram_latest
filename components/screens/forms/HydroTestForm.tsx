'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Save, RotateCcw, AlertCircle, CheckCircle, XCircle } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

export default function HydroTestForm() {
  const { data, mutate } = useSWR('/api/documents/testing/hydro-tests', fetcher)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [form, setForm] = useState({
    test_report_number: `HTR-${Date.now().toString().slice(-6)}`,
    test_date: new Date().toISOString().split('T')[0],
    product_name: '',
    product_code: '',
    batch_number: '',
    test_pressure_applied: 0,
    test_pressure_unit: 'bar',
    test_duration_minutes: 0,
    temperature_during_test: 25,
    test_environment: 'controlled',
    pass_fail_result: 'pass',
    observations: '',
    leakage_detected: 'no',
    deformation_detected: 'no',
    tested_by: '',
    approved_by: '',
    approval_date: '',
    remarks: '',
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.product_name.trim() || !form.test_pressure_applied) {
      setMessage({ type: 'error', text: 'Product name and test pressure are required' })
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/documents/testing/hydro-tests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (res.ok) {
        setMessage({ type: 'success', text: 'Hydro test report recorded successfully' })
        mutate()
        setForm({
          test_report_number: `HTR-${Date.now().toString().slice(-6)}`,
          test_date: new Date().toISOString().split('T')[0],
          product_name: '',
          product_code: '',
          batch_number: '',
          test_pressure_applied: 0,
          test_pressure_unit: 'bar',
          test_duration_minutes: 0,
          temperature_during_test: 25,
          test_environment: 'controlled',
          pass_fail_result: 'pass',
          observations: '',
          leakage_detected: 'no',
          deformation_detected: 'no',
          tested_by: '',
          approved_by: '',
          approval_date: '',
          remarks: '',
        })
      } else {
        setMessage({ type: 'error', text: 'Failed to record hydro test' })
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
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Hydro Test Report</h3>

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
              <h4 className="font-medium text-gray-900">Test Details</h4>
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder="Test Report Number"
                  value={form.test_report_number}
                  disabled
                  className="px-3 py-2 border border-gray-300 rounded-lg bg-gray-50 text-gray-600"
                />
                <input
                  type="date"
                  value={form.test_date}
                  onChange={e => setForm({ ...form, test_date: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Product Information</h4>
              <input
                type="text"
                placeholder="Product Name"
                value={form.product_name}
                onChange={e => setForm({ ...form, product_name: e.target.value })}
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
                  placeholder="Batch Number"
                  value={form.batch_number}
                  onChange={e => setForm({ ...form, batch_number: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Test Parameters</h4>
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="number"
                  placeholder="Test Pressure"
                  step="0.01"
                  value={form.test_pressure_applied}
                  onChange={e => setForm({ ...form, test_pressure_applied: parseFloat(e.target.value) })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <select
                  value={form.test_pressure_unit}
                  onChange={e => setForm({ ...form, test_pressure_unit: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="bar">bar</option>
                  <option value="psi">psi</option>
                  <option value="kPa">kPa</option>
                  <option value="MPa">MPa</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="number"
                  placeholder="Test Duration (minutes)"
                  value={form.test_duration_minutes}
                  onChange={e => setForm({ ...form, test_duration_minutes: parseInt(e.target.value) })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <input
                  type="number"
                  placeholder="Temperature (°C)"
                  step="0.1"
                  value={form.temperature_during_test}
                  onChange={e => setForm({ ...form, temperature_during_test: parseFloat(e.target.value) })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <select
                value={form.test_environment}
                onChange={e => setForm({ ...form, test_environment: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="controlled">Controlled Lab</option>
                <option value="ambient">Ambient</option>
                <option value="extreme_hot">Extreme Hot</option>
                <option value="extreme_cold">Extreme Cold</option>
              </select>
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Test Results</h4>
              <select
                value={form.pass_fail_result}
                onChange={e => setForm({ ...form, pass_fail_result: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="pass">Pass</option>
                <option value="fail">Fail</option>
                <option value="conditional_pass">Conditional Pass</option>
              </select>
              <div className="grid grid-cols-2 gap-4">
                <select
                  value={form.leakage_detected}
                  onChange={e => setForm({ ...form, leakage_detected: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="no">No Leakage</option>
                  <option value="minor">Minor Leakage</option>
                  <option value="major">Major Leakage</option>
                </select>
                <select
                  value={form.deformation_detected}
                  onChange={e => setForm({ ...form, deformation_detected: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="no">No Deformation</option>
                  <option value="minor">Minor Deformation</option>
                  <option value="major">Major Deformation</option>
                </select>
              </div>
              <textarea
                placeholder="Observations..."
                value={form.observations}
                onChange={e => setForm({ ...form, observations: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Approval</h4>
              <input
                type="text"
                placeholder="Tested By"
                value={form.tested_by}
                onChange={e => setForm({ ...form, tested_by: e.target.value })}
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
                {loading ? 'Saving...' : 'Record Test'}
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
          <h3 className="font-semibold text-gray-900 mb-4">Recent Tests</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {data?.tests?.slice(0, 10).map((test: any) => (
              <div key={test.id} className="p-2 bg-gray-50 rounded border border-gray-200 text-sm">
                <p className="font-medium text-gray-900">{test.test_report_number}</p>
                <p className="text-xs text-gray-600">{test.product_name}</p>
                <div className="flex items-center gap-1">
                  {test.pass_fail_result === 'pass' ? (
                    <CheckCircle className="w-3 h-3 text-green-600" />
                  ) : (
                    <XCircle className="w-3 h-3 text-red-600" />
                  )}
                  <p className={`text-xs font-medium ${test.pass_fail_result === 'pass' ? 'text-green-700' : 'text-red-700'}`}>
                    {test.pass_fail_result.toUpperCase()}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
