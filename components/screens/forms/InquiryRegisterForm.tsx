'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Save, RotateCcw } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

export default function InquiryRegisterForm() {
  const [formData, setFormData] = useState({
    customerName: '',
    email: '',
    phone: '',
    inquiryDate: new Date().toISOString().split('T')[0],
    productInterest: '',
    budget: '',
    status: 'New',
    notes: '',
  })

  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const { data: records } = useSWR('/api/documents/inquiries', fetcher)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await fetch('/api/documents/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      })
      if (res.ok) {
        setMessage('Inquiry saved successfully!')
        setFormData({
          customerName: '',
          email: '',
          phone: '',
          inquiryDate: new Date().toISOString().split('T')[0],
          productInterest: '',
          budget: '',
          status: 'New',
          notes: '',
        })
        setTimeout(() => setMessage(''), 3000)
      }
    } catch (err) {
      setMessage('Error saving inquiry')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Form */}
      <div className="lg:col-span-2">
        <Card className="p-6">
          <form onSubmit={handleSubmit} className="space-y-6">
            {message && (
              <div className="p-3 bg-green-50 border border-green-200 rounded text-sm text-green-700">
                {message}
              </div>
            )}

            {/* Contact Section */}
            <div className="border-b pb-4">
              <h3 className="font-semibold text-slate-900 mb-4">Contact Information</h3>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Customer Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.customerName}
                    onChange={(e) => setFormData({ ...formData, customerName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Enter customer name"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
                    <input
                      type="email"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="Email address"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Phone</label>
                    <input
                      type="tel"
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="Phone number"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Inquiry Details */}
            <div className="border-b pb-4">
              <h3 className="font-semibold text-slate-900 mb-4">Inquiry Details</h3>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Inquiry Date</label>
                    <input
                      type="date"
                      value={formData.inquiryDate}
                      onChange={(e) => setFormData({ ...formData, inquiryDate: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Budget</label>
                    <input
                      type="number"
                      value={formData.budget}
                      onChange={(e) => setFormData({ ...formData, budget: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="Budget amount"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Product Interest</label>
                  <input
                    type="text"
                    value={formData.productInterest}
                    onChange={(e) => setFormData({ ...formData, productInterest: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Describe the product or service of interest"
                  />
                </div>
              </div>
            </div>

            {/* Status & Notes */}
            <div>
              <h3 className="font-semibold text-slate-900 mb-4">Status & Notes</h3>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option>New</option>
                    <option>In Discussion</option>
                    <option>Quoted</option>
                    <option>Won</option>
                    <option>Lost</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Notes</label>
                  <textarea
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    rows={4}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Additional notes about the inquiry"
                  />
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex gap-3 pt-4">
              <Button
                type="submit"
                disabled={loading}
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white gap-2"
              >
                <Save className="w-4 h-4" />
                {loading ? 'Saving...' : 'Save Inquiry'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setFormData({
                  customerName: '',
                  email: '',
                  phone: '',
                  inquiryDate: new Date().toISOString().split('T')[0],
                  productInterest: '',
                  budget: '',
                  status: 'New',
                  notes: '',
                })}
                className="gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                Clear
              </Button>
            </div>
          </form>
        </Card>
      </div>

      {/* Recent Records */}
      <div className="lg:col-span-1">
        <Card className="p-6">
          <h3 className="font-semibold text-slate-900 mb-4">Recent Inquiries</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {records?.data?.slice(0, 10).map((record: any, idx: number) => (
              <div key={idx} className="p-3 bg-slate-50 border border-slate-200 rounded text-sm hover:bg-blue-50 cursor-pointer">
                <p className="font-medium text-slate-900 truncate">{record.customerName}</p>
                <p className="text-xs text-slate-600">{record.status}</p>
              </div>
            ))}
            {!records?.data || records.data.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">No inquiries yet</p>
            )}
          </div>
        </Card>
      </div>
    </div>
  )
}
