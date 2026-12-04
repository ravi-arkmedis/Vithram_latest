'use client'

import React, { useState, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Card } from '@/components/ui/card'
import { CheckCircle2, AlertCircle } from 'lucide-react'
import { useToast } from '@/lib/hooks/useToast'

export function PlanningScreen() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const orderId = searchParams.get('orderId')
  const toast = useToast()

  const [order, setOrder] = useState<any>(null)
  const [planning, setPlanning] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)

  const [plannedStartDate, setPlannedStartDate] = useState('')
  const [plannedEndDate, setPlannedEndDate] = useState('')
  const [allMaterialsAvailable, setAllMaterialsAvailable] = useState(true)

  useEffect(() => {
    async function fetch() {
      if (!orderId) return
      try {
        const [orderRes, planRes] = await Promise.all([
          fetch(`/api/orders/${orderId}`),
          fetch(`/api/phase1/planning?orderId=${orderId}`),
        ])
        const orderData = await orderRes.json()
        const planData = await planRes.json()

        setOrder(orderData.order)
        setPlanning(planData.planning)
        if (planData.planning) {
          setPlannedStartDate(planData.planning.planned_start_date || '')
          setPlannedEndDate(planData.planning.planned_end_date || '')
          setAllMaterialsAvailable(planData.planning.all_materials_available ?? true)
        }
      } catch (e) {
        toast.error('Failed to load order')
      } finally {
        setLoading(false)
      }
    }
    fetch()
  }, [orderId])

  async function handleApprove() {
    if (!plannedStartDate || !plannedEndDate) {
      toast.error('Planned dates required')
      return
    }
    if (!allMaterialsAvailable) {
      toast.error('Please resolve material shortages first')
      return
    }
    setSubmitting(true)
    try {
      const res = await fetch('/api/phase1/planning', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, plannedStartDate, plannedEndDate, allMaterialsAvailable, approve: true }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      toast.success(`Work Order Created: ${data.workOrderNo}`)
      setTimeout(() => router.push('/dashboard/phase1/orders'), 1500)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) return <div className="p-8 text-center">Loading...</div>
  if (!order) return <div className="p-8 text-center text-red-600">Order not found</div>

  return (
    <div className="space-y-6">
      <div className="border-b pb-6">
        <h1 className="text-3xl font-bold text-slate-900">Planning Module</h1>
        <p className="text-slate-600 mt-2">Order: <span className="font-semibold">{order.order_number}</span></p>
      </div>

      {/* Material Availability */}
      <Card className="p-6 bg-green-50 border-l-4 border-l-green-500">
        <div className="flex items-center gap-3 mb-4">
          <input
            type="checkbox"
            checked={allMaterialsAvailable}
            onChange={(e) => setAllMaterialsAvailable(e.target.checked)}
            disabled={submitting || planning?.status === 'released'}
            className="w-5 h-5 rounded cursor-pointer"
          />
          <label className="font-bold text-green-900">All Materials Available for Production</label>
          {allMaterialsAvailable && <CheckCircle2 className="w-5 h-5 text-green-600 ml-auto" />}
        </div>
        {!allMaterialsAvailable && (
          <div className="text-sm text-green-800 mt-2 p-3 bg-green-100 rounded">
            Material shortages have been identified and will be tracked for procurement
          </div>
        )}
      </Card>

      {/* Production Schedule */}
      <Card className="p-6">
        <h2 className="font-bold text-slate-900 mb-4">Production Schedule</h2>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-2">Planned Start Date</label>
            <input
              type="date"
              value={plannedStartDate}
              onChange={(e) => setPlannedStartDate(e.target.value)}
              disabled={submitting || planning?.status === 'released'}
              className="w-full p-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-2">Planned End Date</label>
            <input
              type="date"
              value={plannedEndDate}
              onChange={(e) => setPlannedEndDate(e.target.value)}
              disabled={submitting || planning?.status === 'released'}
              className="w-full p-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>
        {plannedStartDate && plannedEndDate && (
          <p className="text-sm text-slate-600 mt-3">
            Duration: {Math.ceil((new Date(plannedEndDate).getTime() - new Date(plannedStartDate).getTime()) / (1000 * 60 * 60 * 24))} days
          </p>
        )}
      </Card>

      {/* Order Deadline */}
      <Card className="p-6 bg-blue-50 border-l-4 border-l-blue-500">
        <p className="text-sm text-slate-600">Customer Delivery Deadline</p>
        <p className="font-bold text-lg text-blue-900 mt-1">
          {order.required_delivery_date ? new Date(order.required_delivery_date).toLocaleDateString() : '—'}
        </p>
      </Card>

      {planning?.status === 'released' && (
        <Card className="p-6 bg-green-50 border-l-4 border-l-green-500">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-green-600 flex-shrink-0" />
            <div>
              <h3 className="font-bold text-green-900">Planning Approved</h3>
              <p className="text-sm text-green-800 mt-1">Work Order: {planning.work_order_request_no}</p>
            </div>
          </div>
        </Card>
      )}

      <div className="flex gap-3 justify-end pt-6 border-t">
        <button onClick={() => router.back()} className="px-6 py-2.5 rounded-lg border border-slate-300 font-semibold text-slate-700 hover:bg-slate-50" disabled={submitting}>Cancel</button>
        {plannedStartDate && plannedEndDate && allMaterialsAvailable && (
          <button onClick={handleApprove} disabled={submitting} className="px-6 py-2.5 rounded-lg bg-green-600 hover:bg-green-700 text-white font-bold">
            {submitting ? 'Creating Work Order...' : 'Approve & Create Work Order'}
          </button>
        )}
      </div>
    </div>
  )
}
