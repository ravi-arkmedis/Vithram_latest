// Loads one recorded payment for correction: its current values, every Invoice of the same OC it
// can be allocated to (balances computed WITHOUT this payment's own allocation), and its change history.

import { describeInvoiceDbError } from './invoice-server'

type DbError = { code?: string; message?: string }

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)

export const SCRIPT_151_MESSAGE =
  'Editing a recorded payment needs scripts/151_invoice_payment_edit_history.sql. Run it in the Supabase SQL editor first.'

/** scripts/151 has not been run: a column, table or function it adds is missing. */
export function isMissingScript151(e: DbError | null | undefined): boolean {
  if (!e) return false
  if (e.code === '42703' || e.code === 'PGRST204') return /revision|updated_at|updated_by/i.test(e.message ?? '')
  if (e.code === '42P01' || e.code === 'PGRST205') return /invoice_payment_changes/i.test(e.message ?? '')
  if (e.code === 'PGRST202' || e.code === '42883') return /edit_invoice_payment/i.test(e.message ?? '')
  return /edit_invoice_payment|invoice_payment_changes/i.test(e.message ?? '')
}

export interface EditablePayment {
  id: string
  kind: 'record' | 'legacy'
  amount: number
  receivedDate: string
  mode: string | null
  reference: string | null
  notes: string | null
  revision: number
  createdAt: string | null
}

export interface AllocationCandidate {
  invoiceId: string
  invoiceNumber: string | null
  invoiceDate: string | null
  /** Outstanding balance if this payment did not exist. */
  available: number
  /** What this payment currently applies to the Invoice. */
  applied: number
}

export interface PaymentChange {
  id: string
  revision: number
  reason: string
  changedAt: string
  changedBy: string | null
  previous: Record<string, any>
  next: Record<string, any>
}

type LoadResult =
  | { status: number; error: string }
  | { payment: EditablePayment; candidates: AllocationCandidate[]; history: PaymentChange[] }

export async function loadPaymentForEdit(service: any, invoiceId: string, paymentId: string): Promise<LoadResult> {
  const { data: invoice, error: invoiceError } = await service
    .from('invoices')
    .select('id, order_id')
    .eq('id', invoiceId)
    .maybeSingle()
  if (invoiceError) {
    const d = describeInvoiceDbError(invoiceError)
    return { status: d.status, error: d.message }
  }
  if (!invoice) return { status: 404, error: 'Invoice not found.' }
  const orderId = String(invoice.order_id)

  const { data: siblings, error: siblingError } = await service
    .from('invoices')
    .select('id, invoice_number, invoice_date, grand_total, amounts, issued_at')
    .eq('order_id', orderId)
    .eq('status', 'issued')
  if (siblingError) {
    const d = describeInvoiceDbError(siblingError)
    return { status: d.status, error: d.message }
  }
  const siblingRows: any[] = siblings ?? []
  const siblingIds = siblingRows.map((s) => s.id as string)

  let payment: EditablePayment | null = null

  const rec = await service
    .from('invoice_payment_records')
    .select('id, amount, received_date, mode, reference, notes, revision, created_at')
    .eq('id', paymentId)
    .eq('order_id', orderId)
    .maybeSingle()
  if (rec.error) {
    if (isMissingScript151(rec.error)) return { status: 503, error: SCRIPT_151_MESSAGE }
    const d = describeInvoiceDbError(rec.error)
    return { status: d.status, error: d.message }
  }
  if (rec.data) {
    payment = {
      id: rec.data.id,
      kind: 'record',
      amount: round2(num(rec.data.amount)),
      receivedDate: rec.data.received_date,
      mode: rec.data.mode ?? null,
      reference: rec.data.reference ?? null,
      notes: rec.data.notes ?? null,
      revision: num(rec.data.revision),
      createdAt: rec.data.created_at ?? null,
    }
  } else {
    const leg = await service
      .from('invoice_payments')
      .select('id, invoice_id, amount, payment_date, mode, reference, notes, revision, created_at, payment_record_id')
      .eq('id', paymentId)
      .is('payment_record_id', null)
      .maybeSingle()
    if (leg.error) {
      if (isMissingScript151(leg.error)) return { status: 503, error: SCRIPT_151_MESSAGE }
      const d = describeInvoiceDbError(leg.error)
      return { status: d.status, error: d.message }
    }
    if (leg.data && siblingIds.includes(leg.data.invoice_id)) {
      payment = {
        id: leg.data.id,
        kind: 'legacy',
        amount: round2(num(leg.data.amount)),
        receivedDate: leg.data.payment_date,
        mode: leg.data.mode ?? null,
        reference: leg.data.reference ?? null,
        notes: leg.data.notes ?? null,
        revision: num(leg.data.revision),
        createdAt: leg.data.created_at ?? null,
      }
    }
  }
  if (!payment) return { status: 404, error: 'Payment not found for this OC.' }

  const { data: allPayments, error: payError } = await service
    .from('invoice_payments')
    .select('id, invoice_id, amount, payment_record_id')
    .in('invoice_id', siblingIds.length ? siblingIds : ['00000000-0000-0000-0000-000000000000'])
  if (payError) {
    const d = describeInvoiceDbError(payError)
    return { status: d.status, error: d.message }
  }

  const paidByOthers = new Map<string, number>()
  const applied = new Map<string, number>()
  const hasOwnRow = new Set<string>()
  for (const p of allPayments ?? []) {
    const own = payment.kind === 'record' ? p.payment_record_id === payment.id : p.id === payment.id
    if (own) {
      applied.set(p.invoice_id, round2((applied.get(p.invoice_id) ?? 0) + num(p.amount)))
      hasOwnRow.add(p.invoice_id)
    } else {
      paidByOthers.set(p.invoice_id, round2((paidByOthers.get(p.invoice_id) ?? 0) + num(p.amount)))
    }
  }

  const candidates: AllocationCandidate[] = siblingRows
    .filter((s) => payment!.kind === 'record' || hasOwnRow.has(s.id))
    .map((s) => {
      const available = Math.max(
        round2(num(s.grand_total) - num(s.amounts?.advanceApplied) - (paidByOthers.get(s.id) ?? 0)),
        0,
      )
      return {
        invoiceId: s.id as string,
        invoiceNumber: (s.invoice_number ?? null) as string | null,
        invoiceDate: (s.invoice_date ?? null) as string | null,
        available,
        applied: applied.get(s.id) ?? 0,
        issuedAt: String(s.issued_at ?? ''),
        hasRow: hasOwnRow.has(s.id),
      }
    })
    .filter((c) => c.available > 0 || c.hasRow)
    .sort((a, b) => {
      const da = a.invoiceDate ?? '9999-12-31'
      const db = b.invoiceDate ?? '9999-12-31'
      return da === db ? a.issuedAt.localeCompare(b.issuedAt) : da.localeCompare(db)
    })
    .map(({ issuedAt: _i, hasRow: _h, ...rest }) => rest)

  const historyQuery = service
    .from('invoice_payment_changes')
    .select('id, revision, reason, changed_at, changed_by, previous_values, new_values')
    .order('changed_at', { ascending: false })
  const { data: changeRows, error: changeError } =
    payment.kind === 'record'
      ? await historyQuery.eq('payment_record_id', payment.id)
      : await historyQuery.eq('legacy_payment_id', payment.id)
  if (changeError) {
    if (isMissingScript151(changeError)) return { status: 503, error: SCRIPT_151_MESSAGE }
    const d = describeInvoiceDbError(changeError)
    return { status: d.status, error: d.message }
  }

  const userIds = Array.from(new Set((changeRows ?? []).map((c: any) => c.changed_by).filter(Boolean) as string[]))
  const names = new Map<string, string>()
  if (userIds.length > 0) {
    const { data: profiles } = await service.from('profiles').select('id, name, email').in('id', userIds)
    for (const p of profiles ?? []) names.set(p.id, p.name || p.email || 'User')
  }

  const history: PaymentChange[] = (changeRows ?? []).map((c: any) => ({
    id: c.id,
    revision: num(c.revision),
    reason: c.reason,
    changedAt: c.changed_at,
    changedBy: c.changed_by ? (names.get(c.changed_by) ?? 'User') : null,
    previous: c.previous_values ?? {},
    next: c.new_values ?? {},
  }))

  return { payment, candidates, history }
}
