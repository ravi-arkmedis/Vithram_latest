'use client'

import React from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/shared'
import { Link2, Trash2, Eye } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

interface Inquiry {
  id: string
  s_no: number
  customer_name: string
  item_description: string
  offer_ref_no: string
  offer_date: string
  po_ref_no: string
  po_date: string
  status: string
}

export default function InquiryRegisterTab() {
  const { data, isLoading, error } = useSWR('/api/documents/inquiries', fetcher)
  const inquiries: Inquiry[] = data?.inquiries ?? []

  // Status color mapping
  const getStatusColor = (status: string) => {
    const statusMap: Record<string, string> = {
      'Quoted': 'bg-blue-100 text-blue-700',
      'Won': 'bg-green-100 text-green-700',
      'Lost': 'bg-red-100 text-red-700',
      'In Negotiation': 'bg-yellow-100 text-yellow-700',
    }
    return statusMap[status] || 'bg-gray-100 text-gray-700'
  }

  if (error) return (
    <Card className="p-6 text-center text-red-600">
      Failed to load inquiry register
    </Card>
  )

  if (isLoading) return (
    <Card className="p-6">
      <div className="space-y-4">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="h-12 bg-slate-100 rounded animate-pulse" />
        ))}
      </div>
    </Card>
  )

  if (inquiries.length === 0) return (
    <Card className="p-6 text-center text-slate-500">
      No inquiries found
    </Card>
  )

  return (
    <div className="space-y-4">
      {/* Summary Stats */}
      <div className="grid grid-cols-4 gap-4">
        {[
          { label: 'Total Inquiries', value: inquiries.length, color: 'blue' },
          { label: 'Won', value: inquiries.filter(i => i.status === 'Won').length, color: 'green' },
          { label: 'In Progress', value: inquiries.filter(i => i.status === 'In Negotiation' || i.status === 'Quoted').length, color: 'yellow' },
          { label: 'Lost', value: inquiries.filter(i => i.status === 'Lost').length, color: 'red' },
        ].map(stat => (
          <Card key={stat.label} className="p-4">
            <p className={`text-sm font-medium text-${stat.color}-600`}>{stat.label}</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{stat.value}</p>
          </Card>
        ))}
      </div>

      {/* Inquiries Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-6 py-3 text-left font-semibold text-slate-700">S.No</th>
                <th className="px-6 py-3 text-left font-semibold text-slate-700">Customer</th>
                <th className="px-6 py-3 text-left font-semibold text-slate-700">Item Description</th>
                <th className="px-6 py-3 text-left font-semibold text-slate-700">Offer Ref</th>
                <th className="px-6 py-3 text-left font-semibold text-slate-700">Offer Date</th>
                <th className="px-6 py-3 text-left font-semibold text-slate-700">PO Ref</th>
                <th className="px-6 py-3 text-left font-semibold text-slate-700">PO Date</th>
                <th className="px-6 py-3 text-left font-semibold text-slate-700">Status</th>
                <th className="px-6 py-3 text-left font-semibold text-slate-700">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {inquiries.map(inquiry => (
                <tr key={inquiry.id} className="hover:bg-slate-50 transition-colors">
                  <td className="px-6 py-3 text-slate-900 font-medium">{inquiry.s_no}</td>
                  <td className="px-6 py-3 text-slate-900 font-medium">{inquiry.customer_name}</td>
                  <td className="px-6 py-3 text-slate-600 max-w-xs truncate">{inquiry.item_description}</td>
                  <td className="px-6 py-3 text-slate-600 font-mono text-xs">{inquiry.offer_ref_no}</td>
                  <td className="px-6 py-3 text-slate-600">{inquiry.offer_date}</td>
                  <td className="px-6 py-3 text-slate-600 font-mono text-xs">{inquiry.po_ref_no}</td>
                  <td className="px-6 py-3 text-slate-600">{inquiry.po_date}</td>
                  <td className="px-6 py-3">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusColor(inquiry.status)}`}>
                      {inquiry.status}
                    </span>
                  </td>
                  <td className="px-6 py-3">
                    <div className="flex gap-2">
                      <button className="p-1.5 text-slate-400 hover:text-blue-600 transition-colors" title="Link to Order">
                        <Link2 className="w-4 h-4" />
                      </button>
                      <button className="p-1.5 text-slate-400 hover:text-slate-600 transition-colors" title="View">
                        <Eye className="w-4 h-4" />
                      </button>
                      <button className="p-1.5 text-slate-400 hover:text-red-600 transition-colors" title="Delete">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Info Banner */}
      <Card className="p-4 bg-blue-50 border border-blue-100">
        <p className="text-sm text-blue-900">
          <strong>Data Source:</strong> This table is populated from the MKT-R-02 Enquiry Register Excel file. Manage inquiries, track conversion to orders, and mark status changes.
        </p>
      </Card>
    </div>
  )
}
