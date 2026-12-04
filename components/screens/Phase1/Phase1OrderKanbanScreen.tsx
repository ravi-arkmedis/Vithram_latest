'use client'

import React, { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ChevronRight, AlertCircle, CheckCircle2, Clock } from 'lucide-react'

const STAGES = [
  { id: 'sales', label: 'Sales Check', color: 'bg-blue-50', borderColor: 'border-l-blue-500' },
  { id: 'finance', label: 'Finance Check', color: 'bg-purple-50', borderColor: 'border-l-purple-500' },
  { id: 'engineering', label: 'Engineering GA/BOM', color: 'bg-amber-50', borderColor: 'border-l-amber-500' },
  { id: 'planning', label: 'Planning', color: 'bg-green-50', borderColor: 'border-l-green-500' },
  { id: 'production', label: 'Ready for Production', color: 'bg-emerald-50', borderColor: 'border-l-emerald-500' },
]

export function Phase1OrderKanbanScreen() {
  const router = useRouter()
  const [orders, setOrders] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function fetch() {
      try {
        const res = await fetch('/api/orders')
        const data = await res.json()
        // Filter to Phase 1 orders only (current_stage is one of our stages)
        const phase1Orders = (data.orders || []).filter((o: any) => 
          ['sales', 'finance', 'engineering', 'planning', 'production'].includes(o.current_stage)
        )
        setOrders(phase1Orders)
      } catch (e) {
        console.error('Failed to load orders:', e)
      } finally {
        setLoading(false)
      }
    }
    fetch()
  }, [])

  const stageGroups = STAGES.map((stage) => ({
    ...stage,
    orders: orders.filter((o) => o.current_stage === stage.id),
  }))

  const handleOrderClick = (orderId: string, stage: string) => {
    const routeMap: Record<string, string> = {
      sales: '/dashboard/phase1/sales-check',
      finance: '/dashboard/phase1/finance-check',
      engineering: '/dashboard/phase1/engineering',
      planning: '/dashboard/phase1/planning',
    }
    const route = routeMap[stage]
    if (route) router.push(`${route}?orderId=${orderId}`)
  }

  if (loading) return <div className="p-8 text-center">Loading orders...</div>

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="border-b pb-6">
        <h1 className="text-3xl font-bold text-slate-900">Phase 1: Order Lifecycle Workflow</h1>
        <p className="text-slate-600 mt-2">Track orders through Sales → Finance → Engineering → Planning → Production</p>
        <p className="text-slate-500 text-sm mt-1">Total Orders: {orders.length}</p>
      </div>

      {/* Kanban Board */}
      <div className="grid grid-cols-5 gap-4 pb-8 overflow-x-auto">
        {stageGroups.map((stage) => (
          <div key={stage.id} className="min-w-[320px]">
            {/* Stage Header */}
            <div className={`${stage.color} border-l-4 ${stage.borderColor} rounded-t-lg p-4`}>
              <h2 className="font-bold text-slate-900">{stage.label}</h2>
              <p className="text-2xl font-black text-slate-900 mt-2">{stage.orders.length}</p>
            </div>

            {/* Stage Cards */}
            <div className={`${stage.color} border-l-4 ${stage.borderColor} rounded-b-lg p-4 space-y-3 min-h-96 border border-t-0`}>
              {stage.orders.length === 0 ? (
                <p className="text-slate-400 text-sm text-center py-8">No orders</p>
              ) : (
                stage.orders.map((order) => (
                  <Card
                    key={order.id}
                    onClick={() => handleOrderClick(order.id, stage.id)}
                    className="p-3 cursor-pointer hover:shadow-md transition-shadow bg-white border-l-4 border-l-slate-300"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <p className="font-mono font-bold text-blue-600 text-sm">{order.order_number}</p>
                        <p className="text-xs text-slate-600 truncate mt-1">{order.customer_name}</p>
                        {order.risk_score === 'high' && (
                          <div className="flex items-center gap-1 mt-2 text-red-600">
                            <AlertCircle className="w-3 h-3" />
                            <span className="text-xs font-semibold">HIGH RISK</span>
                          </div>
                        )}
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 flex-shrink-0" />
                    </div>
                  </Card>
                ))
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Summary Stats */}
      <Card className="p-6 bg-slate-50">
        <h3 className="font-bold text-slate-900 mb-4">Pipeline Summary</h3>
        <div className="grid grid-cols-5 gap-4">
          {stageGroups.map((stage) => (
            <div key={stage.id} className="text-center">
              <p className="text-2xl font-black text-slate-900">{stage.orders.length}</p>
              <p className="text-xs text-slate-600 mt-1">{stage.label}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
