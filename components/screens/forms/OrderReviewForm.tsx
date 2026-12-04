'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Save, RotateCcw } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

export default function OrderReviewForm() {
  const [formData, setFormData] = useState({
    orderReviewNumber: '',
    customerPoReference: '',
    orderReviewDate: new Date().toISOString().split('T')[0],
    scheduledDeliveryDate: '',
    reviewStatus: 'Draft',
    remarks: '',
  })

  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const { data: records } = useSWR('/api/documents/order-reviews', fetcher)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await fetch('/api/documents/order-reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      })
      if (res.ok) {
        setMessage('Order review saved successfully!')
        setFormData({
          orderReviewNumber: '',
          customerPoReference: '',
          orderReviewDate: new Date().toISOString().split('T')[0],
          scheduledDeliveryDate: '',
          reviewStatus: 'Draft',
          remarks: '',
        })
        setTimeout(() => setMessage(''), 3000)
      }
    } catch {
      setMessage('Error saving order review')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2">
        <Card className="p-6">
          <form onSubmit={handleSubmit} className="space-y-6">
            {message && (
              <div className="p-3 bg-green-50 border border-green-200 rounded text-sm text-green-700">
                {message}
              </div>
            )}

            <div className="border-b pb-4">
              <h3 className="font-semibold text-slate-900 mb-4">Review Information</h3>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Order Review Number *</label>
                    <input
                      type="text"
                      required
                      value={formData.orderReviewNumber}
                      onChange={(e) => setFormData({ ...formData, orderReviewNumber: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="ORD-REV-001"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Customer PO Reference *</label>
                    <input
                      type="text"
                      required
                      value={formData.customerPoReference}
                      onChange={(e) => setFormData({ ...formData, customerPoReference: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="PO-12345"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="border-b pb-4">
              <h3 className="font-semibold text-slate-900 mb-4">Timeline</h3>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Order Review Date</label>
                    <input
                      type="date"
                      value={formData.orderReviewDate}
                      onChange={(e) => setFormData({ ...formData, orderReviewDate: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Scheduled Delivery Date</label>
                    <input
                      type="date"
                      value={formData.scheduledDeliveryDate}
                      onChange={(e) => setFormData({ ...formData, scheduledDeliveryDate: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="border-b pb-4">
              <h3 className="font-semibold text-slate-900 mb-4">Review Status</h3>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">Status</label>
                <select
                  value={formData.reviewStatus}
                  onChange={(e) => setFormData({ ...formData, reviewStatus: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option>Draft</option>
                  <option>Reviewed</option>
                  <option>Approved</option>
                  <option>On Hold</option>
                  <option>Rejected</option>
                </select>
              </div>
            </div>

            <div>
              <h3 className="font-semibold text-slate-900 mb-4">Remarks</h3>
              <textarea
                value={formData.remarks}
                onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
                rows={5}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Add any remarks, observations, or notes about the order review..."
              />
            </div>

            <div className="flex gap-3 pt-4">
              <Button type="submit" disabled={loading} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white gap-2">
                <Save className="w-4 h-4" />
                {loading ? 'Saving...' : 'Save Order Review'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setFormData({
                  orderReviewNumber: '',
                  customerPoReference: '',
                  orderReviewDate: new Date().toISOString().split('T')[0],
                  scheduledDeliveryDate: '',
                  reviewStatus: 'Draft',
                  remarks: '',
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

      <div className="lg:col-span-1">
        <Card className="p-6">
          <h3 className="font-semibold text-slate-900 mb-4">Recent Reviews</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {records?.data?.slice(0, 10).map((record: any, idx: number) => (
              <div key={idx} className="p-3 bg-slate-50 border border-slate-200 rounded text-sm hover:bg-blue-50 cursor-pointer">
                <p className="font-medium text-slate-900 truncate">{record.orderReviewNumber}</p>
                <p className="text-xs text-slate-600">{record.reviewStatus}</p>
              </div>
            ))}
            {!records?.data || records.data.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">No reviews yet</p>
            )}
          </div>
        </Card>
      </div>
    </div>
  )
}
