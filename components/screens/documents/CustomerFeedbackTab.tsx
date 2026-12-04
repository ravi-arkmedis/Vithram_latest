'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Star, Trash2, Eye } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

interface CustomerFeedback {
  id: string
  customer_name: string
  contact_email: string
  overall_rating: number
  product_satisfaction: number
  service_satisfaction: number
  delivery_satisfaction: number
  would_recommend: boolean
  feedback_date: string
  created_at: string
}

export default function CustomerFeedbackTab() {
  const { data, isLoading, error } = useSWR('/api/documents/customer-feedback', fetcher, { revalidateOnFocus: false })
  const feedbacks: CustomerFeedback[] = data?.feedback ?? []
  const [showForm, setShowForm] = useState(false)

  const renderStars = (rating: number) => (
    <div className="flex gap-0.5">
      {[...Array(5)].map((_, i) => (
        <Star
          key={i}
          className={`w-4 h-4 ${i < rating ? 'fill-yellow-400 text-yellow-400' : 'text-slate-300'}`}
        />
      ))}
    </div>
  )

  if (error) return (
    <Card className="p-6 text-center text-red-600">
      Failed to load customer feedback
    </Card>
  )

  return (
    <div className="space-y-4">
      {/* Header Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {[
          { label: 'Total Feedback', value: feedbacks.length, color: 'blue' },
          { label: 'Avg. Rating', value: feedbacks.length > 0 ? (feedbacks.reduce((s, f) => s + f.overall_rating, 0) / feedbacks.length).toFixed(1) : '—', color: 'yellow' },
          { label: 'Would Recommend', value: feedbacks.filter(f => f.would_recommend).length, color: 'green' },
          { label: 'This Month', value: feedbacks.filter(f => new Date(f.created_at).getMonth() === new Date().getMonth()).length, color: 'purple' },
        ].map(stat => (
          <Card key={stat.label} className="p-4">
            <p className={`text-sm font-medium text-${stat.color}-600`}>{stat.label}</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{stat.value}</p>
          </Card>
        ))}
      </div>

      {/* Add Feedback Button */}
      <div className="flex justify-end">
        <Button onClick={() => setShowForm(!showForm)} className="gap-2">
          {showForm ? 'Cancel' : '+ Collect Feedback'}
        </Button>
      </div>

      {/* Feedback Form */}
      {showForm && (
        <Card className="p-6 bg-green-50 border-2 border-green-200">
          <h3 className="text-lg font-semibold text-slate-900 mb-4">Customer Satisfaction Survey</h3>
          <form className="space-y-4 max-h-96 overflow-y-auto">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Customer Name *</label>
                <input
                  type="text"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                  placeholder="Customer name"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Email *</label>
                <input
                  type="email"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                  placeholder="Email address"
                />
              </div>
            </div>

            {/* Ratings */}
            {[
              { label: 'Product Satisfaction', name: 'product' },
              { label: 'Service Satisfaction', name: 'service' },
              { label: 'Delivery Satisfaction', name: 'delivery' },
              { label: 'Overall Rating', name: 'overall' },
            ].map(rating => (
              <div key={rating.name}>
                <label className="block text-sm font-medium text-slate-700 mb-2">{rating.label}</label>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map(star => (
                    <button
                      key={star}
                      type="button"
                      className="p-1 hover:scale-110 transition-transform"
                    >
                      <Star className="w-6 h-6 fill-yellow-400 text-yellow-400" />
                    </button>
                  ))}
                </div>
              </div>
            ))}

            {/* Comments */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Additional Feedback</label>
              <textarea
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                placeholder="Share any additional feedback..."
                rows={3}
              />
            </div>

            {/* Would Recommend */}
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" className="w-4 h-4 rounded border-slate-300" />
              Would recommend us to others
            </label>

            {/* Submit */}
            <div className="flex gap-2 pt-2">
              <Button type="submit" className="bg-green-600">Submit Feedback</Button>
              <Button type="button" onClick={() => setShowForm(false)} variant="outline">Cancel</Button>
            </div>
          </form>
        </Card>
      )}

      {/* Feedback List */}
      {isLoading ? (
        <Card className="p-6">
          <div className="space-y-3">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="h-24 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        </Card>
      ) : feedbacks.length === 0 ? (
        <Card className="p-6 text-center text-slate-500">
          <p>No customer feedback collected yet</p>
          <p className="text-sm mt-1">Start collecting feedback to track satisfaction</p>
        </Card>
      ) : (
        <div className="grid gap-4">
          {feedbacks.map(feedback => (
            <Card key={feedback.id} className="p-4 hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <h4 className="font-semibold text-slate-900">{feedback.customer_name}</h4>
                    <div className="flex gap-1">
                      {renderStars(feedback.overall_rating)}
                    </div>
                  </div>
                  <p className="text-sm text-slate-600">{feedback.contact_email}</p>
                  <div className="grid grid-cols-3 gap-4 mt-3 text-sm">
                    <div>
                      <p className="text-slate-500">Product</p>
                      <div className="flex gap-0.5 mt-1">{renderStars(feedback.product_satisfaction)}</div>
                    </div>
                    <div>
                      <p className="text-slate-500">Service</p>
                      <div className="flex gap-0.5 mt-1">{renderStars(feedback.service_satisfaction)}</div>
                    </div>
                    <div>
                      <p className="text-slate-500">Delivery</p>
                      <div className="flex gap-0.5 mt-1">{renderStars(feedback.delivery_satisfaction)}</div>
                    </div>
                  </div>
                  {feedback.would_recommend && (
                    <p className="text-xs text-green-600 mt-2 font-medium">✓ Would recommend</p>
                  )}
                  <p className="text-xs text-slate-400 mt-2">
                    {new Date(feedback.created_at).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button className="p-2 text-slate-400 hover:text-slate-600 transition-colors">
                    <Eye className="w-4 h-4" />
                  </button>
                  <button className="p-2 text-slate-400 hover:text-red-600 transition-colors">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Info Banner */}
      <Card className="p-4 bg-green-50 border border-green-100">
        <p className="text-sm text-green-900">
          <strong>Post-Delivery Surveys:</strong> Collect customer satisfaction feedback after delivery. Track ratings and recommendations to improve service quality.
        </p>
      </Card>
    </div>
  )
}
