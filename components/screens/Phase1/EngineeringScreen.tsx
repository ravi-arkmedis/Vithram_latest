'use client'

import React, { useState, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Card } from '@/components/ui/card'
import { CheckCircle2 } from 'lucide-react'
import { useToast } from '@/lib/hooks/useToast'

export function EngineeringScreen() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const orderId = searchParams.get('orderId')
  const toast = useToast()

  const [order, setOrder] = useState<any>(null)
  const [engineering, setEngineering] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)

  const [gaDrawingNumber, setGaDrawingNumber] = useState('')
  const [bomItems, setBomItems] = useState<any[]>([])
  const [newPartNo, setNewPartNo] = useState('')
  const [newPartDesc, setNewPartDesc] = useState('')
  const [newPartQty, setNewPartQty] = useState(1)

  useEffect(() => {
    async function fetch() {
      if (!orderId) return
      try {
        const [orderRes, engRes] = await Promise.all([
          fetch(`/api/orders/${orderId}`),
          fetch(`/api/phase1/engineering?orderId=${orderId}`),
        ])
        const orderData = await orderRes.json()
        const engData = await engRes.json()

        setOrder(orderData.order)
        setEngineering(engData.engineering)
        if (engData.engineering) {
          setGaDrawingNumber(engData.engineering.ga_drawing_number || '')
          setBomItems(engData.engineering.bom_items || [])
        }
      } catch (e) {
        toast.error('Failed to load order')
      } finally {
        setLoading(false)
      }
    }
    fetch()
  }, [orderId])

  function addBomItem() {
    if (!newPartNo.trim()) {
      toast.error('Enter part number')
      return
    }
    setBomItems([...bomItems, {
      part_number: newPartNo,
      description: newPartDesc,
      quantity: newPartQty,
    }])
    setNewPartNo('')
    setNewPartDesc('')
    setNewPartQty(1)
  }

  async function handleApprove() {
    if (!gaDrawingNumber.trim() || bomItems.length === 0) {
      toast.error('GA number and BOM items required')
      return
    }
    setSubmitting(true)
    try {
      const res = await fetch('/api/phase1/engineering', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, gaDrawingNumber, bomItems, bomFinalized: true, approve: true }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      toast.success('Engineering Released for Planning')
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
        <h1 className="text-3xl font-bold text-slate-900">Engineering: GA & BOM</h1>
        <p className="text-slate-600 mt-2">Order: <span className="font-semibold">{order.order_number}</span></p>
      </div>

      <Card className="p-6 bg-amber-50 border-l-4 border-l-amber-500">
        <h2 className="font-bold text-slate-900">GA Drawing</h2>
        <input
          type="text"
          placeholder="GA Drawing Number (e.g., GA-2024-001)"
          value={gaDrawingNumber}
          onChange={(e) => setGaDrawingNumber(e.target.value)}
          disabled={submitting || engineering?.status === 'approved'}
          className="w-full mt-2 p-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
        />
      </Card>

      <Card className="p-6">
        <h2 className="font-bold text-slate-900 mb-4">Bill of Materials</h2>
        {bomItems.length > 0 && (
          <div className="space-y-2 mb-4">
            {bomItems.map((item, i) => (
              <div key={i} className="p-3 bg-slate-50 rounded border text-sm">
                <p className="font-semibold">{item.part_number}</p>
                <p className="text-slate-600">{item.description} × {item.quantity}</p>
              </div>
            ))}
          </div>
        )}
        <div className="space-y-2">
          <input
            type="text"
            placeholder="Part Number"
            value={newPartNo}
            onChange={(e) => setNewPartNo(e.target.value)}
            disabled={submitting}
            className="w-full p-2 border border-slate-300 rounded text-sm"
          />
          <input
            type="text"
            placeholder="Description"
            value={newPartDesc}
            onChange={(e) => setNewPartDesc(e.target.value)}
            disabled={submitting}
            className="w-full p-2 border border-slate-300 rounded text-sm"
          />
          <input
            type="number"
            min="1"
            value={newPartQty}
            onChange={(e) => setNewPartQty(parseInt(e.target.value))}
            disabled={submitting}
            className="w-full p-2 border border-slate-300 rounded text-sm"
          />
          <button
            onClick={addBomItem}
            disabled={submitting}
            className="w-full p-2 bg-blue-600 hover:bg-blue-700 text-white rounded font-semibold text-sm"
          >
            Add to BOM
          </button>
        </div>
      </Card>

      {engineering?.status === 'approved' && (
        <Card className="p-6 bg-green-50 border-l-4 border-l-green-500">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-green-600 flex-shrink-0" />
            <div>
              <h3 className="font-bold text-green-900">Engineering Approved</h3>
              <p className="text-sm text-green-800 mt-1">Released for Planning</p>
            </div>
          </div>
        </Card>
      )}

      <div className="flex gap-3 justify-end pt-6 border-t">
        <button onClick={() => router.back()} className="px-6 py-2.5 rounded-lg border border-slate-300 font-semibold text-slate-700 hover:bg-slate-50" disabled={submitting}>Cancel</button>
        {bomItems.length > 0 && gaDrawingNumber.trim() && (
          <button onClick={handleApprove} disabled={submitting} className="px-6 py-2.5 rounded-lg bg-green-600 hover:bg-green-700 text-white font-bold">
            {submitting ? 'Releasing...' : 'Finalize & Release'}
          </button>
        )}
      </div>
    </div>
  )
}
