'use client'

import React, { useState, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { CheckCircle2, AlertCircle, Clock, X } from 'lucide-react'
import { useToast } from '@/lib/hooks/useToast'

export function SalesChecklistScreen() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const orderId = searchParams.get('orderId')
  const toast = useToast()

  const [order, setOrder] = useState<any>(null)
  const [salesCheck, setSalesCheck] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)

  const [poQuoteVerified, setPoQuoteVerified] = useState(false)
  const [deliveryAddressConfirmed, setDeliveryAddressConfirmed] = useState(false)
  const [transportVerified, setTransportVerified] = useState(false)
  const [commercialTermsOk, setCommercialTermsOk] = useState(false)
  const [rejectReason, setRejectReason] = useState('')

  useEffect(() => {
    async function fetch() {
      if (!orderId) return
      try {
        const [orderRes, checkRes] = await Promise.all([
          fetch(`/api/orders/${orderId}`),
          fetch(`/api/phase1/sales-check?orderId=${orderId}`),
        ])
        const orderData = await orderRes.json()
        const checkData = await checkRes.json()

        setOrder(orderData.order)
        setSalesCheck(checkData.salesCheck)
        if (checkData.salesCheck) {
          setPoQuoteVerified(checkData.salesCheck.po_quote_verified)
          setDeliveryAddressConfirmed(checkData.salesCheck.delivery_address_confirmed)
          setTransportVerified(checkData.salesCheck.transport_verified)
          setCommercialTermsOk(checkData.salesCheck.commercial_terms_ok)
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
    if (!poQuoteVerified || !deliveryAddressConfirmed || !transportVerified || !commercialTermsOk) {
      toast.error('All verifications must be completed')
      return
    }
    setSubmitting(true)
    try {
      const res = await fetch('/api/phase1/sales-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId,
          poQuoteVerified,
          deliveryAddressConfirmed,
          transportVerified,
          commercialTermsOk,
          approve: true,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      toast.success(`Order Confirmation Created: ${data.ocNo}`)
      setTimeout(() => router.push('/dashboard/phase1/orders'), 1500)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleReject() {
    if (!rejectReason.trim()) {
      toast.error('Please provide rejection reason')
      return
    }
    setSubmitting(true)
    try {
      const res = await fetch('/api/phase1/sales-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, rejectReason }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      toast.success('Order rejected')
      setTimeout(() => router.push('/dashboard/phase1/orders'), 1500)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) return <div className="p-8 text-center">Loading...</div>
  if (!order) return <div className="p-8 text-center text-red-600">Order not found</div>

  const allVerified = poQuoteVerified && deliveryAddressConfirmed && transportVerified && commercialTermsOk

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="border-b pb-6">
        <h1 className="text-3xl font-bold text-slate-900">Sales Checklist Verification</h1>
        <p className="text-slate-600 mt-2">Order: <span className="font-semibold">{order.order_number}</span></p>
        <p className="text-slate-600">Customer: <span className="font-semibold">{order.customer_name}</span></p>
      </div>

      {/* Order Details */}
      <Card className="p-6 bg-blue-50 border-l-4 border-l-blue-500">
        <h2 className="font-bold text-slate-900 mb-4">Order Information</h2>
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <p className="text-slate-600">Customer PO</p>
            <p className="font-semibold">{order.customer_po_number || '—'}</p>
          </div>
          <div>
            <p className="text-slate-600">PO Date</p>
            <p className="font-semibold">{order.po_date ? new Date(order.po_date).toLocaleDateString() : '—'}</p>
          </div>
          <div>
            <p className="text-slate-600">Quotation</p>
            <p className="font-semibold">{order.quotation_number || '—'}</p>
          </div>
          <div>
            <p className="text-slate-600">Delivery Required</p>
            <p className="font-semibold">{order.required_delivery_date ? new Date(order.required_delivery_date).toLocaleDateString() : '—'}</p>
          </div>
        </div>
      </Card>

      {/* Checklist */}
      <Card className="p-6">
        <h2 className="font-bold text-slate-900 mb-6">Verification Checklist</h2>
        <div className="space-y-4">
          {[
            { key: 'poQuoteVerified', label: 'PO vs Quotation Match', state: poQuoteVerified, setState: setPoQuoteVerified },
            { key: 'deliveryAddressConfirmed', label: 'Delivery Address Confirmed', state: deliveryAddressConfirmed, setState: setDeliveryAddressConfirmed },
            { key: 'transportVerified', label: 'Transport Requirements Verified', state: transportVerified, setState: setTransportVerified },
            { key: 'commercialTermsOk', label: 'Commercial Terms Accepted', state: commercialTermsOk, setState: setCommercialTermsOk },
          ].map((item) => (
            <div key={item.key} className="flex items-center gap-4 p-4 bg-slate-50 rounded-lg">
              <input
                type="checkbox"
                checked={item.state}
                onChange={(e) => item.setState(e.target.checked)}
                disabled={submitting || salesCheck?.status === 'approved'}
                className="w-5 h-5 rounded cursor-pointer"
              />
              <label className="flex-1 cursor-pointer font-medium text-slate-900">{item.label}</label>
              {item.state && <CheckCircle2 className="w-5 h-5 text-green-600" />}
            </div>
          ))}
        </div>
      </Card>

      {/* Rejection Reason (if rejecting) */}
      {!allVerified && (
        <Card className="p-6 border-orange-200 bg-orange-50">
          <label className="font-bold text-slate-900 block mb-2">Rejection Reason (optional)</label>
          <textarea
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Enter reason if rejecting this order..."
            className="w-full p-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            rows={3}
            disabled={submitting}
          />
        </Card>
      )}

      {/* Status */}
      {salesCheck?.status === 'approved' && (
        <Card className="p-6 bg-green-50 border-l-4 border-l-green-500">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-green-600 flex-shrink-0 mt-1" />
            <div>
              <h3 className="font-bold text-green-900">Order Approved</h3>
              <p className="text-sm text-green-800 mt-1">Order Confirmation Generated: <span className="font-mono">{salesCheck.order_confirmation_no}</span></p>
            </div>
          </div>
        </Card>
      )}

      {salesCheck?.status === 'rejected' && (
        <Card className="p-6 bg-red-50 border-l-4 border-l-red-500">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-6 h-6 text-red-600 flex-shrink-0 mt-1" />
            <div>
              <h3 className="font-bold text-red-900">Order Rejected</h3>
              <p className="text-sm text-red-800 mt-1">{salesCheck.rejection_reason}</p>
            </div>
          </div>
        </Card>
      )}

      {/* Actions */}
      {salesCheck?.status !== 'approved' && (
        <div className="flex gap-3 justify-end pt-6 border-t">
          <button
            onClick={() => router.back()}
            className="px-6 py-2.5 rounded-lg border border-slate-300 font-semibold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50"
            disabled={submitting}
          >
            Cancel
          </button>
          {allVerified ? (
            <button
              onClick={handleApprove}
              disabled={submitting}
              className="px-6 py-2.5 rounded-lg bg-green-600 hover:bg-green-700 text-white font-bold transition-colors disabled:opacity-60"
            >
              {submitting ? 'Approving...' : 'Approve & Generate OC'}
            </button>
          ) : rejectReason.trim() ? (
            <button
              onClick={handleReject}
              disabled={submitting}
              className="px-6 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold transition-colors disabled:opacity-60"
            >
              {submitting ? 'Rejecting...' : 'Reject Order'}
            </button>
          ) : null}
        </div>
      )}
    </div>
  )
}
