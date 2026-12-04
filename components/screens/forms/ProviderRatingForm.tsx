'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Star, Save, RotateCcw, AlertCircle } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

interface ProviderRating {
  id: string
  provider_name: string
  rating_period: string
  quality_score: number
  delivery_score: number
  communication_score: number
  overall_rating: number
  rating_status: string
  comments: string
  review_date: string
}

export default function ProviderRatingForm() {
  const { data } = useSWR('/api/documents/provider-ratings', fetcher)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const [form, setForm] = useState({
    provider_name: '',
    rating_period: new Date().toISOString().split('T')[0],
    quality_score: 4,
    delivery_score: 4,
    communication_score: 4,
    overall_rating: 4,
    rating_status: 'pending',
    comments: '',
    review_date: new Date().toISOString().split('T')[0],
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.provider_name.trim()) {
      setMessage({ type: 'error', text: 'Provider name is required' })
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/documents/provider-ratings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (res.ok) {
        setMessage({ type: 'success', text: 'Rating submitted successfully' })
        setForm({
          provider_name: '',
          rating_period: new Date().toISOString().split('T')[0],
          quality_score: 4,
          delivery_score: 4,
          communication_score: 4,
          overall_rating: 4,
          rating_status: 'pending',
          comments: '',
          review_date: new Date().toISOString().split('T')[0],
        })
      } else {
        setMessage({ type: 'error', text: 'Failed to submit rating' })
      }
    } catch (err) {
      setMessage({ type: 'error', text: 'Error submitting form' })
    } finally {
      setLoading(false)
    }
  }

  const renderStars = (score: number, onChange: (val: number) => void) => (
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map(i => (
        <button
          key={i}
          type="button"
          onClick={() => onChange(i)}
          className="focus:outline-none"
        >
          <Star
            className={`w-6 h-6 ${i <= score ? 'fill-yellow-400 text-yellow-400' : 'text-gray-300'}`}
          />
        </button>
      ))}
      <span className="ml-2 text-sm text-gray-600">{score}/5</span>
    </div>
  )

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Form Section */}
      <div className="lg:col-span-2">
        <Card className="p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Provider Performance Rating</h3>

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
            {/* Provider Details Section */}
            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Provider Details</h4>
              <input
                type="text"
                placeholder="Provider Name"
                value={form.provider_name}
                onChange={e => setForm({ ...form, provider_name: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <div className="grid grid-cols-2 gap-4">
                <input
                  type="date"
                  value={form.rating_period}
                  onChange={e => setForm({ ...form, rating_period: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <input
                  type="date"
                  value={form.review_date}
                  onChange={e => setForm({ ...form, review_date: e.target.value })}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* Ratings Section */}
            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Performance Scores</h4>
              <div className="space-y-3">
                <div>
                  <label className="block text-sm text-gray-700 mb-2">Quality</label>
                  {renderStars(form.quality_score, val =>
                    setForm({ ...form, quality_score: val })
                  )}
                </div>
                <div>
                  <label className="block text-sm text-gray-700 mb-2">Delivery</label>
                  {renderStars(form.delivery_score, val =>
                    setForm({ ...form, delivery_score: val })
                  )}
                </div>
                <div>
                  <label className="block text-sm text-gray-700 mb-2">Communication</label>
                  {renderStars(form.communication_score, val =>
                    setForm({ ...form, communication_score: val })
                  )}
                </div>
              </div>
            </div>

            {/* Status & Comments */}
            <div className="space-y-4">
              <h4 className="font-medium text-gray-900">Review Summary</h4>
              <select
                value={form.rating_status}
                onChange={e => setForm({ ...form, rating_status: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="pending">Pending Review</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </select>
              <textarea
                placeholder="Comments and remarks..."
                value={form.comments}
                onChange={e => setForm({ ...form, comments: e.target.value })}
                rows={4}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
            </div>

            {/* Actions */}
            <div className="flex gap-2 pt-4 border-t">
              <Button type="submit" disabled={loading} className="gap-2">
                <Save className="w-4 h-4" />
                {loading ? 'Saving...' : 'Save Rating'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setForm({
                    provider_name: '',
                    rating_period: new Date().toISOString().split('T')[0],
                    quality_score: 4,
                    delivery_score: 4,
                    communication_score: 4,
                    overall_rating: 4,
                    rating_status: 'pending',
                    comments: '',
                    review_date: new Date().toISOString().split('T')[0],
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

      {/* Recent Ratings List */}
      <div className="lg:col-span-1">
        <Card className="p-4">
          <h3 className="font-semibold text-gray-900 mb-4">Recent Ratings</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {data?.ratings?.slice(0, 10).map((rating: ProviderRating) => (
              <div key={rating.id} className="p-2 bg-gray-50 rounded border border-gray-200 text-sm">
                <p className="font-medium text-gray-900">{rating.provider_name}</p>
                <p className="text-xs text-gray-600">{rating.rating_period}</p>
                <div className="flex gap-1 mt-1">
                  {[1, 2, 3, 4, 5].map(i => (
                    <Star
                      key={i}
                      className={`w-3 h-3 ${
                        i <= Math.round(rating.overall_rating)
                          ? 'fill-yellow-400 text-yellow-400'
                          : 'text-gray-300'
                      }`}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
