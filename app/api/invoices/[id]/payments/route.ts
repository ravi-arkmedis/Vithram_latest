import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import { describeInvoiceDbError, getInvoiceServiceClient, isMissingV2Table } from '@/lib/invoice-server'
import { outstandingBalance } from '@/lib/invoice-calc'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)

type DbError = { code?: string; message?: string }

/** scripts/150 has not been run yet: the payment_record_id column is missing. */
const isMissingRecordColumn = (e: DbError | null | undefined) =>
  !!e && (e.code === '42703' || e.code === 'PGRST204') && /payment_record_id/i.test(e.message ?? '')

/** scripts/150 has not been run yet: the record_invoice_payment function is missing. */
const isMissingRpc = (e: DbError | null | undefined) =>
  !!e && (e.code === 'PGRST202' || e.code === '42883' || /record_invoice_payment/i.test(e.message ?? ''))

const SCRIPT_150_MESSAGE =
  'Recording a payment against several Invoices needs scripts/150_invoice_oc_payments.sql. Run it in the Supabase SQL editor first.'

async function loadSummary(service: any, id: string) {
  const { data: invoice, error } = await service
    .from('invoices')
    .select('id, order_id, invoice_number, status, grand_total, amounts, currency')
    .eq('id', id)
    .maybeSingle()
  if (error) return { error }
  if (!invoice) return { notFound: true as const }

  let rows: any[] | null = null
  let hasRecordColumn = true
  {
    const res = await service
      .from('invoice_payments')
      .select('id, amount, payment_date, mode, reference, notes, created_at, payment_record_id')
      .eq('invoice_id', id)
      .order('payment_date', { ascending: false })
      .order('created_at', { ascending: false })
    if (res.error && isMissingRecordColumn(res.error)) {
      hasRecordColumn = false
      const retry = await service
        .from('invoice_payments')
        .select('id, amount, payment_date, mode, reference, notes, created_at')
        .eq('invoice_id', id)
        .order('payment_date', { ascending: false })
        .order('created_at', { ascending: false })
      if (retry.error && !isMissingV2Table(retry.error)) return { error: retry.error }
      rows = retry.data ?? []
    } else if (res.error) {
      if (!isMissingV2Table(res.error)) return { error: res.error }
      rows = []
    } else {
      rows = res.data ?? []
    }
  }

  // Each payment is saved once; show what it was in total and where it was applied.
  const recordIds = hasRecordColumn
    ? Array.from(new Set(rows!.map((p) => p.payment_record_id).filter(Boolean) as string[]))
    : []
  const recordInfo = new Map<string, { amount: number; allocations: Array<{ invoiceId: string; invoiceNumber: string | null; amount: number }> }>()
  if (recordIds.length > 0) {
    const [{ data: records }, { data: allocRows }] = await Promise.all([
      service.from('invoice_payment_records').select('id, amount').in('id', recordIds),
      service.from('invoice_payments').select('invoice_id, amount, payment_record_id').in('payment_record_id', recordIds),
    ])
    const invoiceIds = Array.from(new Set((allocRows ?? []).map((a: any) => a.invoice_id as string)))
    const { data: invs } = invoiceIds.length
      ? await service.from('invoices').select('id, invoice_number').in('id', invoiceIds)
      : { data: [] as any[] }
    const numberById = new Map<string, string | null>((invs ?? []).map((i: any) => [i.id, i.invoice_number ?? null]))
    for (const r of records ?? []) recordInfo.set(r.id, { amount: round2(num(r.amount)), allocations: [] })
    for (const a of allocRows ?? []) {
      recordInfo.get(a.payment_record_id)?.allocations.push({
        invoiceId: a.invoice_id,
        invoiceNumber: numberById.get(a.invoice_id) ?? null,
        amount: round2(num(a.amount)),
      })
    }
  }
  const payments = rows!.map((p) => {
    const info = p.payment_record_id ? recordInfo.get(p.payment_record_id) : undefined
    return {
      ...p,
      recordAmount: info?.amount ?? null,
      allocations: info?.allocations ?? [],
      editId: (p.payment_record_id as string | null | undefined) ?? p.id,
    }
  })

  const paid = round2(payments.reduce((s: number, p: { amount: unknown }) => s + num(p.amount), 0))
  const advanceApplied = num(invoice.amounts?.advanceApplied)
  const grandTotal = num(invoice.grand_total)
  const summary = {
    grandTotal,
    advanceApplied,
    paid,
    totalPaid: round2(advanceApplied + paid),
    outstanding: outstandingBalance(grandTotal, advanceApplied, paid),
  }

  // Created, unpaid Invoices of the same OC (no drafts, no other OC), oldest Invoice Date first.
  let eligible: Array<{ id: string; invoiceNumber: string | null; invoiceDate: string | null; outstanding: number }> = []
  if (invoice.status === 'issued') {
    const { data: siblings, error: sibError } = await service
      .from('invoices')
      .select('id, invoice_number, invoice_date, grand_total, amounts, issued_at')
      .eq('order_id', invoice.order_id)
      .eq('status', 'issued')
    if (sibError) return { error: sibError }
    const ids = (siblings ?? []).map((s: any) => s.id as string)
    const paidBy = new Map<string, number>()
    if (ids.length > 0) {
      const { data: all, error: allError } = await service.from('invoice_payments').select('invoice_id, amount').in('invoice_id', ids)
      if (allError && !isMissingV2Table(allError)) return { error: allError }
      for (const a of all ?? []) paidBy.set(a.invoice_id, round2((paidBy.get(a.invoice_id) ?? 0) + num(a.amount)))
    }
    eligible = (siblings ?? [])
      .map((s: any) => ({
        id: s.id as string,
        invoiceNumber: (s.invoice_number ?? null) as string | null,
        invoiceDate: (s.invoice_date ?? null) as string | null,
        issuedAt: String(s.issued_at ?? ''),
        outstanding: outstandingBalance(s.grand_total, s.amounts?.advanceApplied, paidBy.get(s.id) ?? 0),
      }))
      .filter((s: { outstanding: number }) => s.outstanding > 0)
      .sort((a: any, b: any) => {
        const da = a.invoiceDate ?? '9999-12-31'
        const db = b.invoiceDate ?? '9999-12-31'
        return da === db ? a.issuedAt.localeCompare(b.issuedAt) : da.localeCompare(db)
      })
      .map(({ issuedAt: _issuedAt, ...rest }: any) => rest)
  }

  return { invoice, payments, summary, eligible }
}

// GET /api/invoices/[id]/payments — payment history, balances and the OC allocation list (read-only).
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const result = await loadSummary(getInvoiceServiceClient(), id)
  if ('error' in result && result.error) {
    const d = describeInvoiceDbError(result.error)
    return NextResponse.json({ error: d.message }, { status: d.status })
  }
  if ('notFound' in result) return NextResponse.json({ error: 'Invoice not found.' }, { status: 404 })
  return NextResponse.json({ payments: result.payments, summary: result.summary, eligible: result.eligible })
}

const RPC_STATUS: Record<string, number> = {
  not_found: 404,
  not_issued: 409,
  balance_changed: 409,
  exceeds_outstanding: 400,
  allocation_total: 400,
  invalid_allocation: 400,
  invalid_amount: 400,
  invalid_date: 400,
}

// POST /api/invoices/[id]/payments — record ONE customer payment and allocate it across
// created Invoices of the same OC. It never changes an Invoice, its PDF or the OC quantities.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  const service = getInvoiceServiceClient()
  const requestKey = String(body.requestKey ?? '').trim().slice(0, 100) || null

  const amount = round2(Number.parseFloat(String(body.amount ?? '')))
  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ error: 'Enter a Payment Amount greater than zero.' }, { status: 400 })
  }
  const receivedDate = String(body.receivedDate ?? body.paymentDate ?? '').trim()
  if (!DATE_RE.test(receivedDate)) {
    return NextResponse.json({ error: 'Payment Received Date is required.' }, { status: 400 })
  }

  const rawAllocations: Array<{ invoiceId?: unknown; amount?: unknown }> = Array.isArray(body.allocations)
    ? body.allocations
    : [{ invoiceId: id, amount }]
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
  const allocated = round2(allocations.reduce((s, a) => s + a.amount, 0))
  if (allocated !== amount) {
    return NextResponse.json(
      { error: `The allocated total (${allocated.toFixed(2)}) must equal the Payment Amount (${amount.toFixed(2)}).` },
      { status: 400 },
    )
  }

  const { data: rpc, error: rpcError } = await service.rpc('record_invoice_payment', {
    p_invoice_id: id,
    p_amount: amount,
    p_received_date: receivedDate,
    p_mode: String(body.mode ?? '').trim().slice(0, 60) || null,
    p_reference: String(body.reference ?? '').trim().slice(0, 120) || null,
    p_notes: String(body.notes ?? body.comment ?? '').trim().slice(0, 500) || null,
    p_request_key: requestKey,
    p_created_by: user.id,
    p_allocations: allocations,
  })

  if (rpcError) {
    if (isMissingRpc(rpcError)) {
      // scripts/150 not run: keep the earlier single-Invoice behaviour working.
      const onlyThisInvoice = allocations.length === 1 && allocations[0].invoiceId === id
      if (!onlyThisInvoice) return NextResponse.json({ error: SCRIPT_150_MESSAGE }, { status: 503 })
      return legacySinglePayment(service, user.id, id, body, amount, receivedDate, requestKey)
    }
    const d = describeInvoiceDbError(rpcError)
    return NextResponse.json({ error: d.message }, { status: d.status })
  }

  if (!rpc?.ok) {
    return NextResponse.json(
      { error: rpc?.message ?? 'Could not record the payment.', code: rpc?.code },
      { status: RPC_STATUS[rpc?.code as string] ?? 400 },
    )
  }

  const after = await loadSummary(service, id)
  return NextResponse.json(
    {
      payment: { id: rpc.payment_id },
      duplicate: rpc.duplicate === true,
      summary: 'summary' in after ? after.summary : undefined,
      eligible: 'eligible' in after ? after.eligible : undefined,
    },
    { status: rpc.duplicate ? 200 : 201 },
  )
}

async function legacySinglePayment(
  service: any,
  userId: string,
  id: string,
  body: any,
  amount: number,
  paymentDate: string,
  requestKey: string | null,
) {
  if (requestKey) {
    const { data: existing } = await service.from('invoice_payments').select('*').eq('request_key', requestKey).maybeSingle()
    if (existing) return NextResponse.json({ payment: existing, duplicate: true })
  }

  const before = await loadSummary(service, id)
  if ('error' in before && before.error) {
    const d = describeInvoiceDbError(before.error)
    return NextResponse.json({ error: d.message }, { status: d.status })
  }
  if ('notFound' in before || !before.invoice || !before.summary) {
    return NextResponse.json({ error: 'Invoice not found.' }, { status: 404 })
  }
  if (before.invoice.status !== 'issued') {
    return NextResponse.json({ error: 'Payments can only be recorded against a created Invoice.' }, { status: 409 })
  }
  if (amount > before.summary.outstanding) {
    return NextResponse.json(
      { error: `Amount exceeds the outstanding balance (${before.summary.outstanding.toLocaleString('en-IN', { minimumFractionDigits: 2 })}).` },
      { status: 400 },
    )
  }

  const { data: inserted, error } = await service
    .from('invoice_payments')
    .insert({
      invoice_id: id,
      amount,
      payment_date: paymentDate,
      mode: String(body.mode ?? '').trim().slice(0, 60) || null,
      reference: String(body.reference ?? '').trim().slice(0, 120) || null,
      notes: String(body.notes ?? body.comment ?? '').trim().slice(0, 500) || null,
      request_key: requestKey,
      created_by: userId,
    })
    .select()
    .single()
  if (error) {
    if (error.code === '23505' && requestKey) {
      const { data: existing } = await service.from('invoice_payments').select('*').eq('request_key', requestKey).maybeSingle()
      if (existing) return NextResponse.json({ payment: existing, duplicate: true })
    }
    const d = describeInvoiceDbError(error)
    return NextResponse.json({ error: d.message }, { status: d.status })
  }

  const after = await loadSummary(service, id)
  if ('summary' in after && after.summary && round2(after.summary.advanceApplied + after.summary.paid) > after.summary.grandTotal) {
    await service.from('invoice_payments').delete().eq('id', inserted.id)
    return NextResponse.json(
      { error: 'Another payment was recorded at the same time and the balance is no longer enough. Reload and try again.' },
      { status: 409 },
    )
  }

  return NextResponse.json({ payment: inserted, summary: 'summary' in after ? after.summary : undefined }, { status: 201 })
}
