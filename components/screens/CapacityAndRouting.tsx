'use client'

import React from 'react'
import { Card } from '@/components/ui/card'
import { MOCK_WORK_CENTERS, MOCK_ROUTING_MASTERS } from '@/lib/constants/mockData'
import { BarChart3, AlertTriangle, TrendingUp } from 'lucide-react'

export function WorkCentreLoad() {
  const workCenters = MOCK_WORK_CENTERS

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Work Centre Load Analysis</h1>
        <p className="text-slate-600 mt-2">Monitor capacity utilization and identify bottlenecks</p>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-6">
          <p className="text-sm font-medium text-slate-600">Total Work Centers</p>
          <p className="text-3xl font-bold mt-2">{workCenters.length}</p>
        </Card>
        <Card className="p-6 bg-red-50 border-red-200">
          <p className="text-sm font-medium text-slate-600">Bottleneck Risk</p>
          <p className="text-3xl font-bold mt-2 text-red-600">{workCenters.filter(wc => wc.bottleneckRisk).length}</p>
        </Card>
        <Card className="p-6">
          <p className="text-sm font-medium text-slate-600">Avg Utilization</p>
          <p className="text-3xl font-bold mt-2">{Math.round(workCenters.reduce((s, wc) => s + wc.currentLoad, 0) / workCenters.length)}%</p>
        </Card>
      </div>

      {/* Work Centers Grid */}
      <div className="space-y-4">
        {workCenters.map(wc => (
          <Card key={wc.id} className={`p-6 border-l-4 ${
            wc.currentLoad > 80 ? 'border-l-red-500' :
            wc.currentLoad > 60 ? 'border-l-yellow-500' :
            'border-l-green-500'
          }`}>
            <div className="flex items-start justify-between mb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">{wc.name}</h3>
                <p className="text-sm text-slate-600">Dept: {wc.department}</p>
              </div>
              <div className="text-right">
                <p className="text-3xl font-bold">{wc.currentLoad}%</p>
                <p className="text-xs text-slate-500">Utilization</p>
              </div>
            </div>

            {/* Capacity Bar */}
            <div className="mb-4">
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600">Capacity: {wc.currentLoad}% of {wc.capacity} units/hr</span>
                <span className="font-medium">{Math.round(wc.currentLoad / 100 * wc.capacity)} units/hr active</span>
              </div>
              <div className="w-full bg-slate-200 rounded-full h-3">
                <div 
                  className={`h-3 rounded-full transition-all ${
                    wc.currentLoad > 80 ? 'bg-red-500' :
                    wc.currentLoad > 60 ? 'bg-yellow-500' :
                    'bg-green-500'
                  }`}
                  style={{ width: `${wc.currentLoad}%` }}
                />
              </div>
            </div>

            {/* Status Indicators */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4 text-sm">
              <div className="bg-slate-50 p-2 rounded">
                <p className="text-slate-500">Operations Scheduled</p>
                <p className="font-bold text-slate-900">{wc.operationsScheduled}</p>
              </div>
              <div className={`p-2 rounded ${wc.bottleneckRisk ? 'bg-red-50' : 'bg-green-50'}`}>
                <p className={`text-slate-500 ${wc.bottleneckRisk ? 'text-red-600' : 'text-green-600'}`}>
                  {wc.bottleneckRisk ? 'Bottleneck Risk' : 'Good'}
                </p>
                <p className="font-bold">{wc.bottleneckRisk ? 'HIGH' : 'OK'}</p>
              </div>
              {wc.suggestedOutsourcing && (
                <div className="bg-blue-50 p-2 rounded col-span-2">
                  <p className="text-blue-600 text-xs">⚠️ Suggested Outsourcing</p>
                  <p className="font-bold text-blue-900">Capacity Available</p>
                </div>
              )}
            </div>

            {/* Recommendations */}
            {wc.currentLoad > 80 && (
              <div className="bg-red-50 border border-red-200 p-3 rounded text-sm">
                <p className="font-semibold text-red-900">⚠️ High Load Alert</p>
                <p className="text-red-700 mt-1">Consider outsourcing or scheduling additional shifts to prevent delays.</p>
              </div>
            )}
          </Card>
        ))}
      </div>
    </div>
  )
}

export function RoutingMaster() {
  const routings = MOCK_ROUTING_MASTERS

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Routing Master</h1>
        <p className="text-slate-600 mt-2">Define and manage production routings and operation sequences</p>
      </div>

      {/* Routing List */}
      <div className="space-y-4">
        {routings.map(routing => (
          <Card key={routing.id} className="p-6">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">{routing.routingNumber}</h3>
                <p className="text-sm text-slate-600">{routing.productName}</p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-600">Total Time: {routing.totalEstimatedTime}h</p>
                <span className={`inline-block px-2 py-1 rounded text-xs font-medium mt-1 ${
                  routing.status === 'active' ? 'bg-green-100 text-green-800' :
                  routing.status === 'draft' ? 'bg-yellow-100 text-yellow-800' :
                  'bg-slate-100 text-slate-800'
                }`}>
                  {routing.status}
                </span>
              </div>
            </div>

            {/* Operations */}
            <div className="space-y-2">
              {routing.operations.map(op => (
                <div key={op.operationId} className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg">
                  <div className="w-8 h-8 rounded-full bg-blue-500 text-white flex items-center justify-center font-bold text-sm">
                    {op.sequenceNumber}
                  </div>
                  <div className="flex-1">
                    <p className="font-medium text-slate-900">{op.operationName}</p>
                    <p className="text-xs text-slate-600">{op.workCenter} • {op.estimatedTime}h</p>
                  </div>
                  <div className="text-right text-sm">
                    <p className="font-medium">{op.resources.join(', ')}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 pt-4 border-t flex justify-between">
              <div className="text-sm">
                <span className="text-slate-600">Created by:</span> {routing.createdBy}
              </div>
              <button className="px-3 py-1 bg-blue-500 text-white text-sm rounded hover:bg-blue-600">Edit</button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  )
}
