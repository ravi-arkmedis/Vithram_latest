'use client'

import React, { useState } from 'react'
import { useRouter } from 'next/navigation'
import useSWR from 'swr'
import { FlaskConical, Search, ChevronRight, Clock, CheckCircle2, XCircle, Play } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

function fmtDate(d?: string | null) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

function StatusChip({ s }: { s: string }) {
  const map: Record<string, string> = {
    'Testing Pending':     'bg-gray-100 text-gray-600',
    'Testing In Progress': 'bg-blue-100 text-blue-700',
    'QC Pending':          'bg-amber-100 text-amber-700',
    'QC Approved':         'bg-green-100 text-green-700',
    'Ready for Dispatch':  'bg-teal-100 text-teal-700',
  }
  return <span className={`inline-flex px-2 py-0.5 rounded text-xs font-semibold ${map[s] ?? 'bg-gray-100 text-gray-600'}`}>{s}</span>
}

function PriorityChip({ p }: { p: string }) {
  const map: Record<string, string> = {
    'High':     'bg-red-100 text-red-700',
    'Critical': 'bg-red-100 text-red-700',
    'Medium':   'bg-yellow-100 text-yellow-700',
    'Low':      'bg-green-100 text-green-700',
  }
  return <span className={`inline-flex px-2 py-0.5 rounded text-xs font-semibold ${map[p] ?? 'bg-gray-100 text-gray-600'}`}>{p}</span>
}

export default function TestingQCListPage() {
  const router = useRouter()
  const [search, setSearch] = useState('')

  const url = `/api/testing-qc${search ? `?search=${encodeURIComponent(search)}` : ''}`
  const { data, isLoading } = useSWR(url, fetcher, { refreshInterval: 30000 })

  const orders: any[] = data?.orders ?? []
  const kpis = data?.kpis ?? {}

  const KPI_CARDS = [
    { label: 'Total Orders',       value: kpis.total          ?? 0, color: 'text-gray-800',   icon: <FlaskConical className="w-5 h-5 text-gray-400" /> },
    { label: 'Testing Pending',    value: kpis.testing_pending ?? 0, color: 'text-gray-700',   icon: <Clock className="w-5 h-5 text-gray-400" /> },
    { label: 'In Progress',        value: kpis.in_progress    ?? 0, color: 'text-blue-700',   icon: <Play className="w-5 h-5 text-blue-400" /> },
    { label: 'QC Pending',         value: kpis.qc_pending     ?? 0, color: 'text-amber-700',  icon: <Clock className="w-5 h-5 text-amber-400" /> },
    { label: 'QC Approved',        value: kpis.qc_approved    ?? 0, color: 'text-green-700',  icon: <CheckCircle2 className="w-5 h-5 text-green-500" /> },
    { label: 'Ready for Dispatch', value: kpis.ready_dispatch ?? 0, color: 'text-teal-700',   icon: <CheckCircle2 className="w-5 h-5 text-teal-500" /> },
  ]

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Testing &amp; QC</h1>
          <p className="text-sm text-gray-500 mt-0.5">Manage hydrostatic, performance, and quality testing for assembly orders</p>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-6 gap-4 mb-6">
        {KPI_CARDS.map(c => (
          <div key={c.label} className="bg-white border border-gray-200 rounded-lg p-4 flex items-center gap-3">
            {c.icon}
            <div>
              <div className={`text-xl font-bold ${c.color}`}>{c.value}</div>
              <div className="text-xs text-gray-500 leading-tight">{c.label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Search */}
      <div className="bg-white border border-gray-200 rounded-lg p-4 mb-4 flex items-center gap-3">
        <Search className="w-4 h-4 text-gray-400 flex-shrink-0" />
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search by testing order no, customer, product..."
          className="flex-1 text-sm outline-none text-gray-800 placeholder-gray-400"
        />
      </div>

      {/* Table */}
      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Testing Order No</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Assembly Order</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Customer</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Product / Pump Model</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Test Type</th>
              <th className="px-4 py-3 text-center font-semibold text-gray-600">Qty</th>
              <th className="px-4 py-3 text-center font-semibold text-gray-600">Priority</th>
              <th className="px-4 py-3 text-center font-semibold text-gray-600">Status</th>
              <th className="px-4 py-3 text-center font-semibold text-gray-600">Delivery Date</th>
              <th className="px-4 py-3 text-center font-semibold text-gray-600"></th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={10} className="px-4 py-12 text-center text-gray-400">Loading testing orders...</td>
              </tr>
            ) : orders.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-12 text-center text-gray-400">
                  No testing orders found. Testing orders are created automatically when an assembly order is &ldquo;Sent to Testing&rdquo;.
                </td>
              </tr>
            ) : (
              orders.map((o: any) => (
                <tr
                  key={o.id}
                  onClick={() => router.push(`/dashboard/testing-qc/${o.id}`)}
                  className="border-b border-gray-50 hover:bg-blue-50/40 cursor-pointer transition-colors"
                >
                  <td className="px-4 py-3 text-blue-600 font-semibold">{o.testing_order_no ?? '—'}</td>
                  <td className="px-4 py-3 text-blue-500">{o.asm_number ?? '—'}</td>
                  <td className="px-4 py-3 text-gray-700">{o.customer_name ?? '—'}</td>
                  <td className="px-4 py-3 text-gray-800 font-medium">{o.pump_model ?? o.component_name ?? '—'}</td>
                  <td className="px-4 py-3 text-gray-600">{o.test_type ?? 'Hydro + Performance'}</td>
                  <td className="px-4 py-3 text-center text-gray-700">{o.test_qty ?? 0} {o.uom ?? 'Nos'}</td>
                  <td className="px-4 py-3 text-center"><PriorityChip p={o.priority ?? 'Medium'} /></td>
                  <td className="px-4 py-3 text-center"><StatusChip s={o.status ?? 'Testing Pending'} /></td>
                  <td className="px-4 py-3 text-center text-gray-500">{fmtDate(o.delivery_date)}</td>
                  <td className="px-4 py-3 text-center">
                    <ChevronRight className="w-4 h-4 text-gray-400 mx-auto" />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
