// Server-side helpers for the Invoice module (service-role Supabase client).

import { createClient as createServiceClient } from '@supabase/supabase-js'
import {
  INVOICE_AUTO_PREFIX,
  buildLineAvailability,
  sumIssuedAmounts,
  type LineAvailability,
  type IssuedAmounts,
} from './invoice-calc'

export function getInvoiceServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

export const INVOICE_TABLE_MISSING_MESSAGE =
  'The Invoices database table is not set up yet. Run scripts/148_invoices.sql in the Supabase SQL editor first.'

const MISSING_TABLE_CODES = new Set(['42P01', 'PGRST205'])

export function isMissingInvoiceTable(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false
  if (error.code && MISSING_TABLE_CODES.has(error.code)) return true
  return /relation .*invoices.* does not exist|could not find the table .*invoices/i.test(error.message ?? '')
}

export const INVOICE_V2_MISSING_MESSAGE =
  'The Invoice amendment, payment and logistics tables are not set up yet. Run scripts/149_invoice_amendments_payments.sql in the Supabase SQL editor first.'

/** A column added by scripts/149 is missing from `invoices`. */
export function isMissingInvoiceColumn(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false
  if (error.code === '42703' || error.code === 'PGRST204') return true
  return /column .*(request_key|invoice_details|amended_at|amended_by)/i.test(error.message ?? '')
}

/** A table created by scripts/149 (invoice_versions / invoice_payments) is missing. */
export function isMissingV2Table(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false
  if (error.code !== '42P01' && error.code !== 'PGRST205') return false
  return /invoice_versions|invoice_payments/i.test(error.message ?? '')
}

/** Maps a database error from the invoice tables to an HTTP status and a useful message. */
export function describeInvoiceDbError(error: { code?: string; message?: string }): { status: number; message: string } {
  if (isMissingInvoiceColumn(error) || isMissingV2Table(error)) return { status: 503, message: INVOICE_V2_MISSING_MESSAGE }
  if (isMissingInvoiceTable(error)) return { status: 503, message: INVOICE_TABLE_MISSING_MESSAGE }
  return { status: 500, message: error.message ?? 'Database error.' }
}

function escapeLike(v: string) {
  return v.replace(/[\\%_]/g, (c) => `\\${c}`)
}

/** Another Invoice already using this number (case-insensitive), whatever its numbering mode. */
export async function findInvoiceNumberClash(
  service: any,
  invoiceNumber: string,
  excludeInvoiceId?: string,
): Promise<{ clash: boolean; error?: string }> {
  const { data, error } = await service
    .from('invoices')
    .select('id')
    .ilike('invoice_number', escapeLike(invoiceNumber.trim()))
    .limit(5)
  if (error) return { clash: false, error: isMissingInvoiceTable(error) ? INVOICE_TABLE_MISSING_MESSAGE : error.message }
  const others = (data ?? []).filter((row: { id: string }) => row.id !== excludeInvoiceId)
  return { clash: others.length > 0 }
}

/** Next INV-YYYY-NNNNN number. The unique index is the final guard; callers retry on a clash. */
export async function generateAutomaticInvoiceNumber(
  service: any,
): Promise<{ number?: string; error?: string }> {
  const year = new Date().getFullYear()
  const prefix = `${INVOICE_AUTO_PREFIX}-${year}-`
  const { data, error } = await service
    .from('invoices')
    .select('invoice_number')
    .ilike('invoice_number', `${escapeLike(prefix)}%`)
    .order('invoice_number', { ascending: false })
    .limit(200)
  if (error) return { error: isMissingInvoiceTable(error) ? INVOICE_TABLE_MISSING_MESSAGE : error.message }
  const pattern = new RegExp(`^${prefix}(\\d+)$`, 'i')
  let max = 0
  for (const row of data ?? []) {
    const m = pattern.exec(String(row.invoice_number ?? ''))
    if (m) max = Math.max(max, Number.parseInt(m[1], 10))
  }
  return { number: `${prefix}${String(max + 1).padStart(5, '0')}` }
}

export interface OrderAvailability {
  order: Record<string, any>
  lines: LineAvailability[]
  issued: Array<{ id: string; lines: any; amounts: any }>
  prior: IssuedAmounts
}

/** Loads an OC plus how much of it issued Invoices have already consumed. Drafts never count. */
export async function loadOrderAvailability(
  service: any,
  orderId: string,
  excludeInvoiceId?: string,
): Promise<OrderAvailability | { error: string; notFound?: boolean }> {
  const { data: order, error: orderError } = await service.from('orders').select('*').eq('id', orderId).maybeSingle()
  if (orderError) return { error: orderError.message }
  if (!order) return { error: 'The source OC could not be found.', notFound: true }

  const { data: issued, error: issuedError } = await service
    .from('invoices')
    .select('id, lines, amounts')
    .eq('order_id', orderId)
    .eq('status', 'issued')
  if (issuedError) {
    return { error: isMissingInvoiceTable(issuedError) ? INVOICE_TABLE_MISSING_MESSAGE : issuedError.message }
  }

  const issuedRows = (issued ?? []).filter((r: { id: string }) => r.id !== excludeInvoiceId)
  return {
    order,
    lines: buildLineAvailability(order, issuedRows),
    issued: issuedRows,
    prior: sumIssuedAmounts(issuedRows),
  }
}
