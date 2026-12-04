'use client'

import React, { useState } from 'react'
import { AlertTriangle, TrendingUp, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

interface WorkCentre {
  id: string
  name: string
  capacity_per_day: number
  current_load: number
  pending_operations: number
  utilization_pct: number
  overload_risk: 'none' | 'medium' | 'high'
}

export function WorkCentreLoadDashboard() {
  const [workCentres] = useState<WorkCentre[]>([
    {
      id: '1',
      name: 'Cutting-1',
      capacity_per_day: 8,
      current_load: 6.2,
      pending_operations: 4,
      utilization_pct: 77.5,
      overload_risk: 'none',
    },
    {
      id: '2',
      name: 'Turning-2',
      capacity_per_day: 8,
      current_load: 7.8,
      pending_operations: 7,
      utilization_pct: 97.5,
      overload_risk: 'high',
    },
    {
      id: '3',
      name: 'Threading-3',
      capacity_per_day: 8,
      current_load: 5.5,
      pending_operations: 3,
      utilization_pct: 68.8,
      overload_risk: 'none',
    },
    {
      id: '4',
      name: 'Assembly-1',
      capacity_per_day: 8,
      current_load: 3.4,
      pending_operations: 2,
      utilization_pct: 42.5,
      overload_risk: 'none',
    },
  ])

  const getRiskColor = (risk: string) => {
    switch (risk) {
      case 'high':
        return 'bg-red-100 text-red-700 border-red-200'
      case 'medium':
        return 'bg-orange-100 text-orange-700 border-orange-200'
      default:
        return 'bg-green-100 text-green-700 border-green-200'
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Work Centre Load Dashboard</h2>
        <p className="text-sm text-slate-600 mt-1">Monitor capacity utilization and identify bottlenecks</p>
      </div>

      {/* Capacity Summary Cards */}
      <div className="grid grid-cols-4 gap-4">
        {workCentres.map((centre) => (
          <Card key={centre.id} className={`p-4 border-l-4 ${getRiskColor(centre.overload_risk)}`}>
            <div className="flex items-start justify-between mb-3">
              <div>
                <p className="font-bold text-slate-900">{centre.name}</p>
                <p className="text-xs text-slate-600">{centre.pending_operations} ops pending</p>
              </div>
              {centre.overload_risk === 'high' && (
                <AlertTriangle className="w-4 h-4 text-red-600" />
              )}
            </div>

            {/* Utilization Bar */}
            <div className="space-y-1 mb-3">
              <div className="flex justify-between text-xs">
                <span className="font-semibold">Utilization</span>
                <span className="font-bold">{centre.utilization_pct}%</span>
              </div>
              <div className="w-full bg-slate-300 rounded-full h-2">
                <div
                  className={`h-2 rounded-full ${
                    centre.utilization_pct > 90
                      ? 'bg-red-500'
                      : centre.utilization_pct > 75
                        ? 'bg-orange-500'
                        : 'bg-green-500'
                  }`}
                  style={{ width: `${Math.min(centre.utilization_pct, 100)}%` }}
                />
              </div>
            </div>

            {/* Capacity Info */}
            <div className="text-xs space-y-1 pt-2 border-t border-current border-opacity-20">
              <p>
                Load: <span className="font-bold">{centre.current_load.toFixed(1)} hrs</span> / {centre.capacity_per_day}
                {' hrs'}
              </p>
              <p className={centre.overload_risk === 'none' ? 'text-green-700' : 'text-red-700'}>
                {centre.overload_risk === 'none' ? '✓ Normal' : '⚠ OVERLOADED'}
              </p>
            </div>

            <Button
              size="sm"
              className="w-full mt-3 text-xs"
              variant={centre.overload_risk === 'none' ? 'outline' : 'default'}
            >
              {centre.overload_risk === 'none' ? 'View Queue' : 'Rebalance'}
            </Button>
          </Card>
        ))}
      </div>

      {/* 7-Day Capacity Forecast */}
      <Card className="p-6">
        <h3 className="font-bold text-slate-900 mb-4">7-Day Capacity Forecast</h3>
        <div className="space-y-4">
          {workCentres.map((centre) => (
            <div key={centre.id}>
              <div className="flex items-center justify-between mb-2">
                <span className="font-semibold text-sm text-slate-700">{centre.name}</span>
                <span className="text-xs text-slate-600">{centre.utilization_pct}% today</span>
              </div>
              <div className="grid grid-cols-7 gap-2">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, idx) => (
                  <div key={day} className="space-y-1">
                    <div className="h-16 bg-slate-50 rounded border border-slate-200 relative overflow-hidden">
                      <div
                        className={`absolute bottom-0 w-full ${
                          idx < 3 ? 'bg-blue-400' : 'bg-green-400'
                        }`}
                        style={{
                          height: `${Math.random() * 80 + 20}%`,
                        }}
                      />
                    </div>
                    <p className="text-xs text-center text-slate-600 font-medium">{day}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Pending Operations Queue */}
      <Card className="p-6">
        <h3 className="font-bold text-slate-900 mb-4">Pending Operations (Priority Queue)</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Seq</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Work Order</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Operation</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Work Centre</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Queue Time</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Std Time</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Due Date</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Risk</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t">
                <td className="px-3 py-2 font-bold">1</td>
                <td className="px-3 py-2 font-mono font-bold text-blue-600">WO-002</td>
                <td className="px-3 py-2">Threading</td>
                <td className="px-3 py-2">Centre 3</td>
                <td className="px-3 py-2">2h 15m</td>
                <td className="px-3 py-2 font-semibold">1.5h</td>
                <td className="px-3 py-2 font-semibold text-red-600">6/19</td>
                <td className="px-3 py-2">
                  <span className="px-2 py-1 bg-red-100 text-red-700 rounded text-xs font-bold">
                    🔴 CRITICAL
                  </span>
                </td>
              </tr>
              <tr className="border-t">
                <td className="px-3 py-2 font-bold">2</td>
                <td className="px-3 py-2 font-mono font-bold text-blue-600">WO-003</td>
                <td className="px-3 py-2">Turning</td>
                <td className="px-3 py-2">Centre 2</td>
                <td className="px-3 py-2">45m</td>
                <td className="px-3 py-2 font-semibold">2.0h</td>
                <td className="px-3 py-2 font-semibold">6/20</td>
                <td className="px-3 py-2">
                  <span className="px-2 py-1 bg-orange-100 text-orange-700 rounded text-xs font-bold">
                    🟡 HIGH
                  </span>
                </td>
              </tr>
              <tr className="border-t">
                <td className="px-3 py-2 font-bold">3</td>
                <td className="px-3 py-2 font-mono font-bold text-blue-600">WO-004</td>
                <td className="px-3 py-2">Turning</td>
                <td className="px-3 py-2">Centre 2</td>
                <td className="px-3 py-2">1h 30m</td>
                <td className="px-3 py-2 font-semibold">1.5h</td>
                <td className="px-3 py-2 font-semibold">6/22</td>
                <td className="px-3 py-2">
                  <span className="px-2 py-1 bg-green-100 text-green-700 rounded text-xs font-bold">
                    🟢 NORMAL
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      {/* Rebalancing Recommendations */}
      <Card className="p-6 bg-orange-50 border-l-4 border-l-orange-500">
        <h3 className="font-bold text-slate-900 mb-3 flex items-center gap-2">
          <AlertTriangle className="w-5 h-5 text-orange-600" />
          Rebalancing Recommendations
        </h3>
        <div className="space-y-2 text-sm text-slate-700">
          <p>
            • <strong>Centre 2 (Turning)</strong> is overloaded by 4 hours. Recommend: Add evening shift or split WO-003 to
            Centre 4
          </p>
          <p>
            • <strong>Centre 4 (Assembly)</strong> has 57.5% spare capacity. Can absorb work from Centre 2
          </p>
          <p>
            • <strong>Critical Alert:</strong> WO-002 due 6/19. Consider expediting or adding shift to Centre 3
          </p>
        </div>
      </Card>
    </div>
  )
}
