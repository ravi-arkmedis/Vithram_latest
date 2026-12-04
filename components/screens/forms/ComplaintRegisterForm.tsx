'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Save, RotateCcw, AlertCircle } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

export default function ComplaintRegisterForm() {
  const [formData, setFormData] = useState({
    complaintNumber: `CMP-${Date.now().toString().slice(-6)}`,
    customerName: '',
    complaintDescription: '',
    referenceNumber: '',
    complaintDate: new Date().toISOString().split('T')[0],
    status: 'Open',
    severity: 'Medium',
    actionTaken: '',
    resolvedDate: '',
  })

  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const { data: records } = useSWR('/api/documents/complaints', fetcher)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await fetch('/api/documents/complaints', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      })
      if (res.ok) {
        setMessage('Complaint registered successfully!')
        setFormData({
          complaintNumber: `CMP-${Date.now().toString().slice(-6)}`,
          customerName: '',
          complaintDescription: '',
          referenceNumber: '',
          complaintDate: new Date().toISOString().split('T')[0],
          status: 'Open',
          severity: 'Medium',
          actionTaken: '',
          resolvedDate: '',
        })
        setTimeout(() => setMessage(''), 3000)
      }
    } catch {
      setMessage('Error registering complaint')
    } finally {
      setLoading(false)
    }
  }

  const severityColor = {
    'Low': 'bg-blue-50 border-blue-200',
    'Medium': 'bg-yellow-50 border-yellow-200',
    'High': 'bg-orange-50 border-orange-200',
    'Critical': 'bg-red-50 border-red-200',
  }

  const statusColor = {
    'Open': 'text-red-600',
    'In Review': 'text-orange-600',
    'Resolved': 'text-green-600',
    'Closed': 'text-slate-600',
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2">
        <Card className={`p-6 ${severityColor[formData.severity as keyof typeof severityColor] || 'bg-slate-50'}`}>
          <form onSubmit={handleSubmit} className="space-y-6">
            {message && (
              <div className="p-3 bg-green-50 border border-green-200 rounded text-sm text-green-700 flex gap-2">
                <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                {message}
              </div>
            )}

            <div className="border-b pb-4">
              <h3 className="font-semibold text-slate-900 mb-4">Complaint Details</h3>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Complaint Number</label>
                    <input
                      type="text"
                      value={formData.complaintNumber}
                      disabled
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-slate-100 text-slate-600"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Complaint Date</label>
                    <input
                      type="date"
                      value={formData.complaintDate}
                      onChange={(e) => setFormData({ ...formData, complaintDate: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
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
                  <label className="block text-sm font-medium text-slate-700 mb-1">Reference Number</label>
                  <input
                    type="text"
                    value={formData.referenceNumber}
                    onChange={(e) => setFormData({ ...formData, referenceNumber: e.target.value })}
                    placeholder="Order ref, PO number, etc."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            </div>

            <div className="border-b pb-4">
              <h3 className="font-semibold text-slate-900 mb-4">Classification</h3>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Severity *</label>
                    <select
                      required
                      value={formData.severity}
                      onChange={(e) => setFormData({ ...formData, severity: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option>Low</option>
                      <option>Medium</option>
                      <option>High</option>
                      <option>Critical</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Status *</label>
                    <select
                      required
                      value={formData.status}
                      onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option>Open</option>
                      <option>In Review</option>
                      <option>Resolved</option>
                      <option>Closed</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>

            <div className="border-b pb-4">
              <h3 className="font-semibold text-slate-900 mb-4">Complaint Description</h3>
              <textarea
                value={formData.complaintDescription}
                onChange={(e) => setFormData({ ...formData, complaintDescription: e.target.value })}
                rows={4}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Describe the complaint in detail..."
              />
            </div>

            <div className="border-b pb-4">
              <h3 className="font-semibold text-slate-900 mb-4">Resolution</h3>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Action Taken</label>
                  <textarea
                    value={formData.actionTaken}
                    onChange={(e) => setFormData({ ...formData, actionTaken: e.target.value })}
                    rows={3}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Describe the action taken to resolve the complaint..."
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Resolved Date</label>
                  <input
                    type="date"
                    value={formData.resolvedDate}
                    onChange={(e) => setFormData({ ...formData, resolvedDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            </div>

            <div className="flex gap-3 pt-4">
              <Button type="submit" disabled={loading} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white gap-2">
                <Save className="w-4 h-4" />
                {loading ? 'Saving...' : 'Register Complaint'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setFormData({
                  complaintNumber: `CMP-${Date.now().toString().slice(-6)}`,
                  customerName: '',
                  complaintDescription: '',
                  referenceNumber: '',
                  complaintDate: new Date().toISOString().split('T')[0],
                  status: 'Open',
                  severity: 'Medium',
                  actionTaken: '',
                  resolvedDate: '',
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
          <h3 className="font-semibold text-slate-900 mb-4">Active Complaints</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {records?.data?.slice(0, 10).map((record: any, idx: number) => (
              <div
                key={idx}
                className={`p-3 border rounded text-sm hover:bg-opacity-75 cursor-pointer ${
                  record.status === 'Open' ? 'bg-red-50 border-red-200' :
                  record.status === 'In Review' ? 'bg-orange-50 border-orange-200' :
                  record.status === 'Resolved' ? 'bg-green-50 border-green-200' :
                  'bg-slate-50 border-slate-200'
                }`}
              >
                <p className="font-medium text-slate-900 truncate">{record.complaintNumber}</p>
                <p className={`text-xs font-semibold ${statusColor[record.status as keyof typeof statusColor]}`}>
                  {record.status}
                </p>
              </div>
            ))}
            {!records?.data || records.data.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">No complaints</p>
            )}
          </div>
        </Card>
      </div>
    </div>
  )
}
