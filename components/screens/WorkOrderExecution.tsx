'use client'

import React from 'react'
import { useWorkOrders } from '@/lib/hooks'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { StatusBadge } from '@/components/shared'
import { CheckCircle2, AlertCircle, Clock } from 'lucide-react'

export function WorkOrderExecution() {
  const { workOrders, updateOperationStatus, getActiveWorkOrders } = useWorkOrders()
  const [selectedWO, setSelectedWO] = React.useState(workOrders[0]?.id)
  const [activeTab, setActiveTab] = React.useState('all')

  const selectedWorkOrder = workOrders.find(wo => wo.id === selectedWO)
  const activeWOs = getActiveWorkOrders()

  const displayedWOs = activeTab === 'all' ? workOrders : activeTab === 'active' ? activeWOs : workOrders.filter(wo => wo.status === 'completed')

  if (!selectedWorkOrder) return <div>No work orders found</div>

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Work Order Management</h1>
        <p className="text-slate-600 mt-2">Track and execute manufacturing operations</p>
      </div>

      {/* WO Selector */}
      <Card className="p-4">
        <label className="text-sm font-semibold text-slate-700 block mb-2">Select Work Order</label>
        <select 
          value={selectedWO || ''}
          onChange={(e) => setSelectedWO(e.target.value)}
          className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          {workOrders.map(wo => (
            <option key={wo.id} value={wo.id}>
              {wo.workOrderNumber} - {wo.productName} ({wo.status})
            </option>
          ))}
        </select>
      </Card>

      {/* WO Details */}
      <Card className="p-6">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <div>
            <p className="text-xs text-slate-500 uppercase font-semibold">WO #</p>
            <p className="text-lg font-bold text-slate-900">{selectedWorkOrder.workOrderNumber}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500 uppercase font-semibold">Order #</p>
            <p className="text-lg font-bold text-slate-900">{selectedWorkOrder.orderNumber}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500 uppercase font-semibold">Product</p>
            <p className="text-lg font-bold text-slate-900">{selectedWorkOrder.productName}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500 uppercase font-semibold">Total Qty</p>
            <p className="text-lg font-bold text-slate-900">{selectedWorkOrder.totalQuantity} units</p>
          </div>
        </div>

        <div className="border-t pt-4">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-sm">
            <div>
              <p className="text-slate-500">Status</p>
              <StatusBadge status={selectedWorkOrder.status} />
            </div>
            <div>
              <p className="text-slate-500">Department</p>
              <p className="font-medium capitalize">{selectedWorkOrder.department}</p>
            </div>
            <div>
              <p className="text-slate-500">Due Date</p>
              <p className="font-medium">{selectedWorkOrder.dueDate.toLocaleDateString()}</p>
            </div>
            <div>
              <p className="text-slate-500">Progress</p>
              <p className="font-bold text-blue-600">{selectedWorkOrder.completionPercentage}%</p>
            </div>
          </div>
        </div>
      </Card>

      {/* Progress Overview */}
      <div className="w-full bg-slate-200 rounded-full h-3">
        <div 
          className="bg-blue-500 h-3 rounded-full transition-all"
          style={{ width: `${selectedWorkOrder.completionPercentage}%` }}
        />
      </div>

      {/* Operations */}
      <Card className="p-6">
        <h3 className="text-lg font-bold text-slate-900 mb-4">Operations</h3>
        <div className="space-y-4">
          {selectedWorkOrder.operations.map((op) => (
            <div key={op.operationId} className="border rounded-lg p-4">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <p className="font-semibold text-slate-900">
                    Seq {op.sequenceNumber}: {op.operationName}
                  </p>
                  <p className="text-sm text-slate-600">{op.workCenter} • Est: {op.estimatedHours}h</p>
                </div>
                <StatusBadge status={op.status} />
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
                <div>
                  <p className="text-xs text-slate-500">Planned</p>
                  <p className="font-bold">{op.plannedQuantity}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Completed</p>
                  <p className="font-bold text-green-600">{op.completedQuantity}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Rejected</p>
                  <p className="font-bold text-red-600">{op.rejectedQuantity}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Pending</p>
                  <p className="font-bold text-yellow-600">{op.pendingQuantity}</p>
                </div>
              </div>

              {op.status === 'pending' && (
                <div className="flex gap-2">
                  <input 
                    type="number" 
                    placeholder="Completed Qty" 
                    className="px-2 py-1 border rounded text-sm flex-1"
                  />
                  <input 
                    type="number" 
                    placeholder="Rejected Qty" 
                    className="px-2 py-1 border rounded text-sm flex-1"
                  />
                  <Button size="sm" className="bg-blue-600">Update</Button>
                </div>
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* All Work Orders */}
      <Card className="p-6">
        <h3 className="text-lg font-bold text-slate-900 mb-4">All Work Orders</h3>
        <div className="flex gap-2 mb-4">
          {['all', 'active', 'completed'].map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-3 py-1 rounded text-sm font-medium transition-colors ${
                activeTab === tab
                  ? 'bg-blue-500 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {displayedWOs.map(wo => (
            <div key={wo.id} className="flex items-center justify-between p-3 border rounded-lg hover:bg-slate-50 cursor-pointer" onClick={() => setSelectedWO(wo.id)}>
              <div className="flex-1">
                <p className="font-medium">{wo.workOrderNumber}</p>
                <p className="text-xs text-slate-600">{wo.productName}</p>
              </div>
              <div className="text-right">
                <p className="font-bold text-blue-600">{wo.completionPercentage}%</p>
                <Badge className="mt-1">{wo.status}</Badge>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
