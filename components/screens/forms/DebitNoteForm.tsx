'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Save, RotateCcw, AlertCircle, Trash2 } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

interface DebitNote {
  id: string
  debit_note_number: string
  debit_note_date: string
  supplier_name: string
  supplier_invoice_ref: string
  reason_for_debit: string
  quantity_affected: number
  amount: number
  reason_details: string
  status: string
}

export default function DebitNoteForm() {
  const { data, mutate } = useSWR('/api/documents/debit-notes', fetcher)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const [form, setForm] = useState({
    debit_note_number: `DN-${Date.now().toString().slice(-6)}`,
    debit_note_date: new Date().toISOString().split('T')[0],
    supplier_name: '',
    supplier_invoice_ref: '',
    reason_for_debit: 'Quality Issue',
    quantity_affected: 0,
    amount: 0,
    reason_details: '',
    status: 'pending',
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.supplier_name.trim()) {
      setMessage({ type: 'error', text: 'Supplier name is required' })
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/documents/debit-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (res.ok) {
        setMessage({ type: 'success', text: 'Debit note created successfully' })
        mutate()
        setForm({
          debit_note_number: `DN-${Date.now().toString().slice(-6)}`,
          debit_note_date: new Date().toISOString().split('T')[0],
          supplier_name: '',
          supplier_invoice_ref: '',
          reason_for_debit: 'Quality Issue',
          quantity_affected: 0,
          amount: 0,
          reason_details: '',
          status: 'pending',
        })
      } else {
        setMessage({ type: 'error', text: 'Failed to create debit note' })
      }
    } catch (err) {
      setMessage({ type: 'error', text: 'Error creating debit note' })
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure?')) return
    try {
      const res = await fetch(`/api/documents/debit-notes/${id}`, { method: 'DELETE' })
      if (res.ok) {
        setMessage({ type: 'success', text: 'Debit note deleted' })
        mutate()
      }
    } catch (err) {
      setMessage({ type: 'error', text: 'Failed to delete' })
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Form Section */}
      <div className="lg:col-span-2">
        <Card className="p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Create Debit Note</h3>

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
            {/* Debit Note Details */}
            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Debit Note Details</h4>
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder="DN Number"
                  value={form.debit_note_number}
                  disabled
                  className="px-3 py-2 border border-gray-300 rounded-lg bg-gray-50 text-gray-600"
                />
                <input
                  type="date"
                  value={form.debit_note_date}
                  onChange={e => setForm({ ...form, debit_note_date: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* Supplier Information */}
            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Supplier Information</h4>
              <input
                type="text"
                placeholder="Supplier Name"
                value={form.supplier_name}
                onChange={e => setForm({ ...form, supplier_name: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="text"
                placeholder="Supplier Invoice Reference"
                value={form.supplier_invoice_ref}
                onChange={e => setForm({ ...form, supplier_invoice_ref: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Debit Reason & Amount */}
            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Debit Details</h4>
              <select
                value={form.reason_for_debit}
                onChange={e => setForm({ ...form, reason_for_debit: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="Quality Issue">Quality Issue</option>
                <option value="Delivery Short">Delivery Short</option>
                <option value="Price Variation">Price Variation</option>
                <option value="Damage">Damage</option>
                <option value="Others">Others</option>
              </select>
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="number"
                  placeholder="Quantity Affected"
                  value={form.quantity_affected}
                  onChange={e => setForm({ ...form, quantity_affected: parseInt(e.target.value) })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <input
                  type="number"
                  placeholder="Amount (₹)"
                  step="0.01"
                  value={form.amount}
                  onChange={e => setForm({ ...form, amount: parseFloat(e.target.value) })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* Reason Details */}
            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Reason Details</h4>
              <textarea
                placeholder="Detailed reason for debit note..."
                value={form.reason_details}
                onChange={e => setForm({ ...form, reason_details: e.target.value })}
                rows={4}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
              <select
                value={form.status}
                onChange={e => setForm({ ...form, status: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="settled">Settled</option>
              </select>
            </div>

            {/* Actions */}
            <div className="flex gap-2 pt-4 border-t">
              <Button type="submit" disabled={loading} className="gap-2">
                <Save className="w-4 h-4" />
                {loading ? 'Creating...' : 'Create Debit Note'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setForm({
                    debit_note_number: `DN-${Date.now().toString().slice(-6)}`,
                    debit_note_date: new Date().toISOString().split('T')[0],
                    supplier_name: '',
                    supplier_invoice_ref: '',
                    reason_for_debit: 'Quality Issue',
                    quantity_affected: 0,
                    amount: 0,
                    reason_details: '',
                    status: 'pending',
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

      {/* Recent Debit Notes List */}
      <div className="lg:col-span-1">
        <Card className="p-4">
          <h3 className="font-semibold text-gray-900 mb-4">Recent Debit Notes</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {data?.debitNotes?.slice(0, 10).map((note: DebitNote) => (
              <div key={note.id} className="p-2 bg-gray-50 rounded border border-gray-200 text-sm hover:bg-gray-100">
                <div className="flex justify-between items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-gray-900 truncate">{note.debit_note_number}</p>
                    <p className="text-xs text-gray-600 truncate">{note.supplier_name}</p>
                    <p className="text-xs text-gray-600">₹{note.amount.toLocaleString('en-IN')}</p>
                  </div>
                  <button
                    onClick={() => handleDelete(note.id)}
                    className="text-red-500 hover:text-red-700 flex-shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
