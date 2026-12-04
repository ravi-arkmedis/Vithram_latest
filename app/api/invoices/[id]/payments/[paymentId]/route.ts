import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import { describeInvoiceDbError, getInvoiceServiceClient } from '@/lib/invoice-server'
import { SCRIPT_151_MESSAGE, isMissingScript151, loadPaymentForEdit } from '@/lib/invoice-payment-edit'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

const RPC_STATUS: Record<string, number> = {
  not_found: 404,
  stale: 409,
  balance_changed: 409,
  reason_required: 400,
  allocation_total: 400,
  invalid_allocation: 400,
  invalid_amount: 400,
  invalid_date: 400,
}

// GET /api/invoices/[id]/payments/[paymentId] — a recorded payment, its allocation candidates and change history (read-only).
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string; paymentId: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id, paymentId } = await params
  const result = await loadPaymentForEdit(getInvoiceServiceClient(), id, paymentId)
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: result.status })
  return NextResponse.json(result)
}

// PUT /api/invoices/[id]/payments/[paymentId] — correct ONE payment and its complete allocation list.
// It never changes an Invoice, a saved Invoice version/PDF or the OC quantities.
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string; paymentId: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id, paymentId } = await params
  const body = await request.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  const reason = String(body.reason ?? '').trim().slice(0, 500)
  if (!reason) return NextResponse.json({ error: 'Enter a Reason for Change before saving.' }, { status: 400 })

  const amount = round2(Number.parseFloat(String(body.amount ?? '')))
  if (!Number.isFinite(amount) || amount < 0) {
    return NextResponse.json({ error: 'Payment Amount cannot be negative.' }, { status: 400 })
  }
  const receivedDate = String(body.receivedDate ?? '').trim()
  if (!DATE_RE.test(receivedDate)) {
    return NextResponse.json({ error: 'Payment Received Date is required.' }, { status: 400 })
  }
  const expectedRevision = Number(body.expectedRevision)
  if (!Number.isInteger(expectedRevision) || expectedRevision < 0) {
    return NextResponse.json({ error: 'Reload the payment and try again.' }, { status: 400 })
  }

  const rawAllocations: Array<{ invoiceId?: unknown; amount?: unknown }> = Array.isArray(body.allocations) ? body.allocations : []
  const allocations = rawAllocations.map((a) => ({
    invoiceId: String(a?.invoiceId ?? ''),
    amount: round2(Number.parseFloat(String(a?.amount ?? '0'))),
  }))
  if (allocations.some((a) => !a.invoiceId || !Number.isFinite(a.amount))) {
    return NextResponse.json({ error: 'Every allocation needs an Invoice and a valid amount.' }, { status: 400 })
  }
  if (allocations.some((a) => a.amount < 0)) {
    return NextResponse.json({ error: 'An allocation cannot be negative.' }, { status: 400 })
  }
  if (amount > 0) {
    const allocated = round2(allocations.reduce((s, a) => s + a.amount, 0))
    if (allocated !== amount) {
      return NextResponse.json(
        { error: `The allocated total (${allocated.toFixed(2)}) must equal the Payment Amount (${amount.toFixed(2)}).` },
        { status: 400 },
      )
    }
  }

  const service = getInvoiceServiceClient()
  const { data: rpc, error: rpcError } = await service.rpc('edit_invoice_payment', {
    p_invoice_id: id,
    p_payment_id: paymentId,
    p_amount: amount,
    p_received_date: receivedDate,
    p_mode: String(body.mode ?? '').trim().slice(0, 60) || null,
    p_reference: String(body.reference ?? '').trim().slice(0, 120) || null,
    p_notes: String(body.notes ?? body.comment ?? '').trim().slice(0, 500) || null,
    p_reason: reason,
    p_expected_revision: expectedRevision,
    p_request_key: String(body.requestKey ?? '').trim().slice(0, 100) || null,
    p_edited_by: user.id,
    p_allocations: allocations,
  })

  if (rpcError) {
    if (isMissingScript151(rpcError)) return NextResponse.json({ error: SCRIPT_151_MESSAGE }, { status: 503 })
    const d = describeInvoiceDbError(rpcError)
    return NextResponse.json({ error: d.message }, { status: d.status })
  }
  if (!rpc?.ok) {
    return NextResponse.json(
      { error: rpc?.message ?? 'Could not save the correction.', code: rpc?.code },
      { status: RPC_STATUS[rpc?.code as string] ?? 400 },
    )
  }
  return NextResponse.json({ ok: true, paymentId, revision: rpc.revision, duplicate: rpc.duplicate === true })
}
