'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Save, RotateCcw, Star } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

export default function CustomerFeedbackForm() {
  const [formData, setFormData] = useState({
    customerName: '',
    orderReference: '',
    productRating: 5,
    serviceRating: 5,
    deliveryRating: 5,
    overallSatisfaction: 'Satisfied',
    wouldRecommend: true,
    comments: '',
    email: '',
  })

  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const { data: records } = useSWR('/api/documents/customer-feedback', fetcher)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await fetch('/api/documents/customer-feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      })
      if (res.ok) {
        setMessage('Feedback saved successfully!')
        setFormData({
          customerName: '',
          orderReference: '',
          productRating: 5,
          serviceRating: 5,
          deliveryRating: 5,
          overallSatisfaction: 'Satisfied',
          wouldRecommend: true,
          comments: '',
          email: '',
        })
        setTimeout(() => setMessage(''), 3000)
      }
    } catch {
      setMessage('Error saving feedback')
    } finally {
      setLoading(false)
    }
  }

  const StarRating = ({ value, onChange }: { value: number; onChange: (v: number) => void }) => (
    <div className="flex gap-2">
      {[1, 2, 3, 4, 5].map(star => (
        <button
          key={star}
          type="button"
          onClick={() => onChange(star)}
          className="transition-transform hover:scale-110"
        >
          <Star
            className={`w-6 h-6 ${star <= value ? 'fill-yellow-400 text-yellow-400' : 'text-slate-300'}`}
          />
        </button>
      ))}
    </div>
  )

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

            {/* Customer Information */}
            <div className="border-b pb-4">
              <h3 className="font-semibold text-slate-900 mb-4">Customer Information</h3>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Customer Name *</label>
                    <input
                      type="text"
                      required
                      value={formData.customerName}
                      onChange={(e) => setFormData({ ...formData, customerName: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Order Reference</label>
                    <input
                      type="text"
                      value={formData.orderReference}
                      onChange={(e) => setFormData({ ...formData, orderReference: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Email for Follow-up</label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            </div>

            {/* Ratings */}
            <div className="border-b pb-4">
              <h3 className="font-semibold text-slate-900 mb-4">Please Rate Your Experience</h3>
              <div className="space-y-6">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">Product Quality</label>
                  <StarRating value={formData.productRating} onChange={(v) => setFormData({ ...formData, productRating: v })} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">Service Quality</label>
                  <StarRating value={formData.serviceRating} onChange={(v) => setFormData({ ...formData, serviceRating: v })} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">Delivery & Timeliness</label>
                  <StarRating value={formData.deliveryRating} onChange={(v) => setFormData({ ...formData, deliveryRating: v })} />
                </div>
              </div>
            </div>

            {/* Satisfaction */}
            <div className="border-b pb-4">
              <h3 className="font-semibold text-slate-900 mb-4">Overall Satisfaction</h3>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">How satisfied are you?</label>
                  <select
                    value={formData.overallSatisfaction}
                    onChange={(e) => setFormData({ ...formData, overallSatisfaction: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option>Very Satisfied</option>
                    <option>Satisfied</option>
                    <option>Neutral</option>
                    <option>Dissatisfied</option>
                    <option>Very Dissatisfied</option>
                  </select>
                </div>
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.wouldRecommend}
                    onChange={(e) => setFormData({ ...formData, wouldRecommend: e.target.checked })}
                    className="w-4 h-4 rounded border-slate-300"
                  />
                  <span className="text-sm font-medium text-slate-700">Would you recommend us to others?</span>
                </label>
              </div>
            </div>

            {/* Feedback */}
            <div>
              <h3 className="font-semibold text-slate-900 mb-4">Additional Feedback</h3>
              <textarea
                value={formData.comments}
                onChange={(e) => setFormData({ ...formData, comments: e.target.value })}
                rows={4}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Tell us about your experience..."
              />
            </div>

            <div className="flex gap-3 pt-4">
              <Button type="submit" disabled={loading} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white gap-2">
                <Save className="w-4 h-4" />
                {loading ? 'Saving...' : 'Submit Feedback'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setFormData({
                  customerName: '',
                  orderReference: '',
                  productRating: 5,
                  serviceRating: 5,
                  deliveryRating: 5,
                  overallSatisfaction: 'Satisfied',
                  wouldRecommend: true,
                  comments: '',
                  email: '',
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
          <h3 className="font-semibold text-slate-900 mb-4">Recent Feedback</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {records?.data?.slice(0, 10).map((record: any, idx: number) => (
              <div key={idx} className="p-3 bg-slate-50 border border-slate-200 rounded text-sm hover:bg-blue-50 cursor-pointer">
                <p className="font-medium text-slate-900 truncate">{record.customerName}</p>
                <div className="flex items-center gap-1 mt-1">
                  {[...Array(record.productRating || 0)].map((_, i) => (
                    <Star key={i} className="w-3 h-3 fill-yellow-400 text-yellow-400" />
                  ))}
                </div>
              </div>
            ))}
            {!records?.data || records.data.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">No feedback yet</p>
            )}
          </div>
        </Card>
      </div>
    </div>
  )
}
