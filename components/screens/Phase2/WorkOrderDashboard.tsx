'use client'

import React, { useState, useEffect } from 'react'
import { Plus, Filter, LayoutGrid, List, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import Link from 'next/link'

interface WorkOrder {
  id: string
  work_order_number: string
  order_id: string
  order_number: string
  product_name: string
  total_quantity: number
  pending_quantity: number
  completed_quantity: number
  rejected_quantity: number
  status: 'new' | 'in_progress' | 'waiting_material' | 'completed' | 'on_hold'
  due_date: string
  priority: 'high' | 'normal' | 'low'
}

export function WorkOrderDashboard() {
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban')
  const [filterStatus, setFilterStatus] = useState('all')
  const [filterPriority, setFilterPriority] = useState('all')

  useEffect(() => {
    fetchWorkOrders()
  }, [])

  async function fetchWorkOrders() {
    setLoading(true)
    try {
      const res = await fetch('/api/phase2/work-orders')
      const data = await res.json()
      setWorkOrders(data.work_orders || [])
    } catch (err) {
      console.error('[v0] Error fetching work orders:', err)
    } finally {
      setLoading(false)
    }
  }

  const filteredOrders = workOrders.filter(
    (wo) =>
      (filterStatus === 'all' || wo.status === filterStatus) &&
      (filterPriority === 'all' || wo.priority === filterPriority)
  )

  const groupedByStatus = {
    new: filteredOrders.filter((w) => w.status === 'new'),
    in_progress: filteredOrders.filter((w) => w.status === 'in_progress'),
    waiting_material: filteredOrders.filter((w) => w.status === 'waiting_material'),
    completed: filteredOrders.filter((w) => w.status === 'completed'),
    on_hold: filteredOrders.filter((w) => w.status === 'on_hold'),
  }

  const priorityColor = (priority: string) => {
    switch (priority) {
      case 'high':
        return 'bg-red-100 text-red-700'
      case 'normal':
        return 'bg-blue-100 text-blue-700'
      case 'low':
        return 'bg-green-100 text-green-700'
      default:
        return 'bg-slate-100 text-slate-700'
    }
  }

  const statusColor = (status: string) => {
    switch (status) {
      case 'new':
        return 'bg-slate-100 text-slate-700'
      case 'in_progress':
        return 'bg-blue-100 text-blue-700'
      case 'waiting_material':
        return 'bg-orange-100 text-orange-700'
      case 'completed':
        return 'bg-green-100 text-green-700'
      case 'on_hold':
        return 'bg-red-100 text-red-700'
      default:
        return 'bg-slate-100 text-slate-700'
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Work Order Dashboard</h2>
          <p className="text-sm text-slate-600 mt-1">Track all work orders and pending quantities</p>
        </div>
        <Link href="/dashboard/orders/new" className="bg-blue-600 hover:bg-blue-700 flex gap-2 text-white! p-4 items-center">
          <Plus className="w-4 h-4 mr- text-white" />
          New Work Order
        </Link>
      </div>

      {/* Controls */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex gap-2">
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">All Status</option>
            <option value="new">New</option>
            <option value="in_progress">In Progress</option>
            <option value="waiting_material">Waiting Material</option>
            <option value="completed">Completed</option>
            <option value="on_hold">On Hold</option>
          </select>

          <select
            value={filterPriority}
            onChange={(e) => setFilterPriority(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">All Priority</option>
            <option value="high">High</option>
            <option value="normal">Normal</option>
            <option value="low">Low</option>
          </select>
        </div>

        <div className="flex gap-1 bg-slate-100 rounded-lg p-1">
          <button
            onClick={() => setViewMode('kanban')}
            className={`p-2 rounded ${viewMode === 'kanban' ? 'bg-white shadow' : ''}`}
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
          <button
            onClick={() => setViewMode('table')}
            className={`p-2 rounded ${viewMode === 'table' ? 'bg-white shadow' : ''}`}
          >
            <List className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
        </div>
      ) : viewMode === 'kanban' ? (
        // Kanban View
        <div className="grid grid-cols-5 gap-3">
          {Object.entries(groupedByStatus).map(([status, orders]) => (
            <div key={status} className="bg-slate-50 rounded-lg p-3 border border-slate-200">
              <h3 className="font-bold text-sm text-slate-900 mb-2 capitalize">
                {status.replace('_', ' ')} ({orders.length})
              </h3>
              <div className="space-y-2">
                {orders.map((wo) => (
                  <Card
                    key={wo.id}
                    className="p-3 border-l-4 cursor-pointer hover:shadow-md transition-shadow"
                    style={{
                      borderLeftColor:
                        wo.priority === 'high'
                          ? '#dc2626'
                          : wo.priority === 'normal'
                            ? '#2563eb'
                            : '#16a34a',
                    }}
                  >
                    <p className="font-mono font-bold text-blue-600 text-xs">{wo.work_order_number}</p>
                    <p className="text-xs text-slate-700 mt-1 font-medium">{wo.product_name}</p>
                    <div className="mt-2 space-y-1 text-xs">
                      <p>
                        Qty: <span className="font-bold">{wo.total_quantity}</span> | Pending:{' '}
                        <span className="font-bold text-orange-600">{wo.pending_quantity}</span>
                      </p>
                      <p>
                        Due: <span className="font-semibold">{new Date(wo.due_date).toLocaleDateString()}</span>
                      </p>
                    </div>
                    <div className="mt-2 flex gap-1">
                      <span className={`px-1.5 py-0.5 rounded text-xs font-bold ${statusColor(status)}`}>
                        {status.replace('_', ' ')}
                      </span>
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        // Table View
        <Card className="overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left font-semibold text-slate-700">WO No</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-700">Order</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-700">Product</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-700">Qty</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-700">Pending</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-700">Status</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-700">Due Date</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-700">Priority</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.map((wo, idx) => (
                <tr key={wo.id} className={`border-t border-slate-100 hover:bg-blue-50 ${idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}`}>
                  <td className="px-4 py-3 font-mono font-bold text-blue-600">{wo.work_order_number}</td>
                  <td className="px-4 py-3 text-slate-700">{wo.order_number}</td>
                  <td className="px-4 py-3 text-slate-900 font-medium">{wo.product_name}</td>
                  <td className="px-4 py-3 font-semibold">{wo.total_quantity}</td>
                  <td className="px-4 py-3">
                    <span className="font-bold text-orange-600">{wo.pending_quantity}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-1 rounded text-xs font-bold ${statusColor(wo.status)}`}>
                      {wo.status.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-700">{new Date(wo.due_date).toLocaleDateString()}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-1 rounded text-xs font-bold ${priorityColor(wo.priority)}`}>
                      {wo.priority}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  )
}
