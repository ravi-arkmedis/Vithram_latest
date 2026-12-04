'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Save, RotateCcw } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

interface ChecklistItem {
  item: string
  checked: boolean
  remarks: string
}

export default function ContractReviewForm() {
  const [formData, setFormData] = useState({
    referenceNumber: '',
    reviewDate: new Date().toISOString().split('T')[0],
    checklistItems: [
      { item: 'Payment Terms Verified', checked: false, remarks: '' },
      { item: 'Delivery Address Confirmed', checked: false, remarks: '' },
      { item: 'Product Specifications Clear', checked: false, remarks: '' },
      { item: 'Quantity & Pricing Verified', checked: false, remarks: '' },
      { item: 'Special Instructions Documented', checked: false, remarks: '' },
      { item: 'Quality Standards Acceptable', checked: false, remarks: '' },
      { item: 'Timeline Feasibility Checked', checked: false, remarks: '' },
      { item: 'Legal Terms Reviewed', checked: false, remarks: '' },
    ] as ChecklistItem[],
  })

  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const { data: records } = useSWR('/api/documents/contract-checklists', fetcher)

  const handleChecklistChange = (idx: number, field: 'checked' | 'remarks', value: any) => {
    const updated = [...formData.checklistItems]
    updated[idx] = { ...updated[idx], [field]: value }
    setFormData({ ...formData, checklistItems: updated })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await fetch('/api/documents/contract-checklists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      })
      if (res.ok) {
        setMessage('Checklist saved successfully!')
        setFormData({
          referenceNumber: '',
          reviewDate: new Date().toISOString().split('T')[0],
          checklistItems: [
            { item: 'Payment Terms Verified', checked: false, remarks: '' },
            { item: 'Delivery Address Confirmed', checked: false, remarks: '' },
            { item: 'Product Specifications Clear', checked: false, remarks: '' },
            { item: 'Quantity & Pricing Verified', checked: false, remarks: '' },
            { item: 'Special Instructions Documented', checked: false, remarks: '' },
            { item: 'Quality Standards Acceptable', checked: false, remarks: '' },
            { item: 'Timeline Feasibility Checked', checked: false, remarks: '' },
            { item: 'Legal Terms Reviewed', checked: false, remarks: '' },
          ],
        })
        setTimeout(() => setMessage(''), 3000)
      }
    } catch {
      setMessage('Error saving checklist')
    } finally {
      setLoading(false)
    }
  }

  const completionPercentage = Math.round(
    (formData.checklistItems.filter(i => i.checked).length / formData.checklistItems.length) * 100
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

            <div className="border-b pb-4">
              <h3 className="font-semibold text-slate-900 mb-4">Review Details</h3>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Reference Number *</label>
                    <input
                      type="text"
                      required
                      value={formData.referenceNumber}
                      onChange={(e) => setFormData({ ...formData, referenceNumber: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Review Date</label>
                    <input
                      type="date"
                      value={formData.reviewDate}
                      onChange={(e) => setFormData({ ...formData, reviewDate: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="border-b pb-4">
              <h3 className="font-semibold text-slate-900 mb-4">Contract Checklist</h3>
              <div className="mb-4 p-3 bg-blue-50 rounded-lg">
                <p className="text-sm text-blue-700">
                  Completion: <strong>{completionPercentage}%</strong>
                </p>
                <div className="w-full bg-blue-200 rounded-full h-2 mt-2">
                  <div className="bg-blue-600 h-2 rounded-full" style={{ width: `${completionPercentage}%` }}></div>
                </div>
              </div>

              <div className="space-y-3">
                {formData.checklistItems.map((item, idx) => (
                  <div key={idx} className="p-4 border border-slate-200 rounded-lg">
                    <div className="flex items-start gap-3 mb-3">
                      <input
                        type="checkbox"
                        checked={item.checked}
                        onChange={(e) => handleChecklistChange(idx, 'checked', e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 mt-1"
                      />
                      <div className="flex-1">
                        <label className="text-sm font-medium text-slate-900">{item.item}</label>
                      </div>
                    </div>
                    <textarea
                      value={item.remarks}
                      onChange={(e) => handleChecklistChange(idx, 'remarks', e.target.value)}
                      rows={2}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="Add remarks or notes"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex gap-3 pt-4">
              <Button type="submit" disabled={loading} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white gap-2">
                <Save className="w-4 h-4" />
                {loading ? 'Saving...' : 'Save Checklist'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setFormData({
                  referenceNumber: '',
                  reviewDate: new Date().toISOString().split('T')[0],
                  checklistItems: formData.checklistItems.map(i => ({ ...i, checked: false, remarks: '' })),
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
                <p className="font-medium text-slate-900 truncate">{record.referenceNumber}</p>
                <p className="text-xs text-slate-600">{record.reviewDate}</p>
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
