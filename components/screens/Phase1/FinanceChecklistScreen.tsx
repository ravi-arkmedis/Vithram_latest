'use client'

import React, { useState, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Card } from '@/components/ui/card'
import { CheckCircle2, AlertCircle } from 'lucide-react'
import { useToast } from '@/lib/hooks/useToast'

export function FinanceChecklistScreen() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const orderId = searchParams.get('orderId')
  const toast = useToast()

  const [order, setOrder] = useState<any>(null)
  const [financeCheck, setFinanceCheck] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)

  const [advancePaymentVerified, setAdvancePaymentVerified] = useState(false)
  const [advanceAmountReceived, setAdvanceAmountReceived] = useState(0)
  const [gstComplianceOk, setGstComplianceOk] = useState(false)
  const [creditWorthinessOk, setCreditWorthinessOk] = useState(false)

  useEffect(() => {
    async function fetch() {
      if (!orderId) return
      try {
        const [orderRes, finRes] = await Promise.all([
          fetch(`/api/orders/${orderId}`),
          fetch(`/api/phase1/finance-check?orderId=${orderId}`),
        ])
        const orderData = await orderRes.json()
        const finData = await finRes.json()

        setOrder(orderData.order)
        setFinanceCheck(finData.financeCheck)
        if (finData.financeCheck) {
          setAdvancePaymentVerified(finData.financeCheck.advance_payment_verified)
          setAdvanceAmountReceived(finData.financeCheck.advance_amount_received)
          setGstComplianceOk(finData.financeCheck.gst_compliance_ok)
          setCreditWorthinessOk(finData.financeCheck.credit_worthiness_ok)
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
    if (!advancePaymentVerified || !gstComplianceOk || !creditWorthinessOk) {
      toast.error('All verifications required')
      return
    }
    setSubmitting(true)
    try {
      const res = await fetch('/api/phase1/finance-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId,
          advancePaymentVerified,
          advanceAmountReceived,
          gstComplianceOk,
          creditWorthinessOk,
          approve: true,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      toast.success(`PI Generated: ${data.piNo}`)
      setTimeout(() => router.push('/dashboard/phase1/orders'), 1500)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) return <div className="p-8 text-center">Loading...</div>
  if (!order) return <div className="p-8 text-center text-red-600">Order not found</div>

  const allVerified = advancePaymentVerified && gstComplianceOk && creditWorthinessOk

  return (
    <div className="space-y-6">
      <div className="border-b pb-6">
        <h1 className="text-3xl font-bold text-slate-900">Finance Checklist Verification</h1>
        <p className="text-slate-600 mt-2">Order: <span className="font-semibold">{order.order_number}</span></p>
      </div>

      <Card className="p-6 bg-purple-50 border-l-4 border-l-purple-500">
        <h2 className="font-bold text-slate-900 mb-4">Order Financial Summary</h2>
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div><p className="text-slate-600">Order Value</p><p className="font-semibold">₹{order.total_order_value?.toLocaleString()}</p></div>
          <div><p className="text-slate-600">Advance %</p><p className="font-semibold">{order.advance_percentage}%</p></div>
          <div><p className="text-slate-600">Credit Days</p><p className="font-semibold">{order.credit_days}</p></div>
          <div><p className="text-slate-600">GST No</p><p className="font-semibold">{order.gst_number || '—'}</p></div>
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="font-bold text-slate-900 mb-6">Verification Checklist</h2>
        <div className="space-y-4">
          {[
            { label: 'Advance Payment Received', state: advancePaymentVerified, setState: setAdvancePaymentVerified },
            { label: 'GST Compliance OK', state: gstComplianceOk, setState: setGstComplianceOk },
            { label: 'Credit Worthiness Verified', state: creditWorthinessOk, setState: setCreditWorthinessOk },
          ].map((item, i) => (
            <div key={i} className="flex items-center gap-4 p-4 bg-slate-50 rounded-lg">
              <input
                type="checkbox"
                checked={item.state}
                onChange={(e) => item.setState(e.target.checked)}
                disabled={submitting || financeCheck?.status === 'approved'}
                className="w-5 h-5 rounded cursor-pointer"
              />
              <label className="flex-1 font-medium text-slate-900">{item.label}</label>
              {item.state && <CheckCircle2 className="w-5 h-5 text-green-600" />}
            </div>
          ))}
        </div>
      </Card>

      {financeCheck?.status === 'approved' && (
        <Card className="p-6 bg-green-50 border-l-4 border-l-green-500">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-green-600 flex-shrink-0" />
            <div>
              <h3 className="font-bold text-green-900">Finance Approved</h3>
              <p className="text-sm text-green-800 mt-1">PI: {financeCheck.proforma_invoice_no}</p>
            </div>
          </div>
        </Card>
      )}

      <div className="flex gap-3 justify-end pt-6 border-t">
        <button onClick={() => router.back()} className="px-6 py-2.5 rounded-lg border border-slate-300 font-semibold text-slate-700 hover:bg-slate-50" disabled={submitting}>Cancel</button>
        {allVerified && (
          <button onClick={handleApprove} disabled={submitting} className="px-6 py-2.5 rounded-lg bg-green-600 hover:bg-green-700 text-white font-bold" >
            {submitting ? 'Approving...' : 'Approve & Generate PI'}
          </button>
        )}
      </div>
    </div>
  )
}
