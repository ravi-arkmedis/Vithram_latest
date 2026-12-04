'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Save, RotateCcw, AlertCircle, Plus, Trash2 } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

export default function AssemblyChecklistForm() {
  const { data, mutate } = useSWR('/api/documents/assembly-checklists', fetcher)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [form, setForm] = useState({
    checklist_number: `AC-${Date.now().toString().slice(-6)}`,
    order_number: '',
    product_name: '',
    assembly_date: new Date().toISOString().split('T')[0],
    technician_name: '',
    checklist_items: [{ item: '', status: 'pending', remarks: '' }],
    overall_status: 'in_progress',
    defects_found: '',
    sign_off_date: '',
  })

  const handleAddItem = () => {
    setForm({
      ...form,
      checklist_items: [...form.checklist_items, { item: '', status: 'pending', remarks: '' }],
    })
  }

  const handleRemoveItem = (idx: number) => {
    setForm({
      ...form,
      checklist_items: form.checklist_items.filter((_, i) => i !== idx),
    })
  }

  const handleItemChange = (idx: number, field: string, value: string) => {
    const items = [...form.checklist_items]
    items[idx] = { ...items[idx], [field]: value }
    setForm({ ...form, checklist_items: items })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.order_number.trim()) {
      setMessage({ type: 'error', text: 'Order number is required' })
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/documents/assembly-checklists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (res.ok) {
        setMessage({ type: 'success', text: 'Checklist submitted successfully' })
        mutate()
        setForm({
          checklist_number: `AC-${Date.now().toString().slice(-6)}`,
          order_number: '',
          product_name: '',
          assembly_date: new Date().toISOString().split('T')[0],
          technician_name: '',
          checklist_items: [{ item: '', status: 'pending', remarks: '' }],
          overall_status: 'in_progress',
          defects_found: '',
          sign_off_date: '',
        })
      } else {
        setMessage({ type: 'error', text: 'Failed to submit checklist' })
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
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Assembly Checklist</h3>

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
              <h4 className="font-medium text-gray-900">Checklist Details</h4>
              <input
                type="text"
                placeholder="Checklist Number"
                value={form.checklist_number}
                disabled
                className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-gray-50 text-gray-600"
              />
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder="Order Number"
                  value={form.order_number}
                  onChange={e => setForm({ ...form, order_number: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <input
                  type="text"
                  placeholder="Product Name"
                  value={form.product_name}
                  onChange={e => setForm({ ...form, product_name: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="date"
                  value={form.assembly_date}
                  onChange={e => setForm({ ...form, assembly_date: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <input
                  type="text"
                  placeholder="Technician Name"
                  value={form.technician_name}
                  onChange={e => setForm({ ...form, technician_name: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <h4 className="font-medium text-gray-900">Checklist Items</h4>
                <Button type="button" size="sm" onClick={handleAddItem} className="gap-1">
                  <Plus className="w-4 h-4" />
                  Add Item
                </Button>
              </div>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {form.checklist_items.map((item, idx) => (
                  <div key={idx} className="p-3 border border-gray-200 rounded-lg space-y-2">
                    <input
                      type="text"
                      placeholder="Check item"
                      value={item.item}
                      onChange={e => handleItemChange(idx, 'item', e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <div className="flex gap-2">
                      <select
                        value={item.status}
                        onChange={e => handleItemChange(idx, 'status', e.target.value)}
                        className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="pending">Pending</option>
                        <option value="passed">Passed</option>
                        <option value="failed">Failed</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(idx)}
                        className="px-3 py-2 text-red-600 hover:bg-red-50 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <input
                      type="text"
                      placeholder="Remarks"
                      value={item.remarks}
                      onChange={e => handleItemChange(idx, 'remarks', e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Summary</h4>
              <select
                value={form.overall_status}
                onChange={e => setForm({ ...form, overall_status: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="in_progress">In Progress</option>
                <option value="passed">Passed</option>
                <option value="failed">Failed</option>
              </select>
              <textarea
                placeholder="Defects Found (if any)"
                value={form.defects_found}
                onChange={e => setForm({ ...form, defects_found: e.target.value })}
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
            </div>

            <div className="flex gap-2 pt-4 border-t">
              <Button type="submit" disabled={loading} className="gap-2">
                <Save className="w-4 h-4" />
                {loading ? 'Saving...' : 'Submit Checklist'}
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
          <h3 className="font-semibold text-gray-900 mb-4">Recent Checklists</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {data?.checklists?.slice(0, 10).map((check: any) => (
              <div key={check.id} className="p-2 bg-gray-50 rounded border border-gray-200 text-sm">
                <p className="font-medium text-gray-900">{check.checklist_number}</p>
                <p className="text-xs text-gray-600">{check.product_name}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
