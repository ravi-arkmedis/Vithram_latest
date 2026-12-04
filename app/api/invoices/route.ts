import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import { INVOICE_TABLE_MISSING_MESSAGE, getInvoiceServiceClient, isMissingInvoiceTable } from '@/lib/invoice-server'
import { ocLineDescription, outstandingBalance } from '@/lib/invoice-calc'
import { saveInvoice } from '@/lib/invoice-save'

const PAGE_SIZE = 1000
const MAX_ROWS = 20000

// Pages through a query so older Invoices are not cut off by the default row limit.
async function fetchAllRows(build: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: any }>) {
  const rows: any[] = []
  for (let from = 0; from < MAX_ROWS; from += PAGE_SIZE) {
    const { data, error } = await build(from, from + PAGE_SIZE - 1)
    if (error) return { rows, error }
    rows.push(...(data ?? []))
    if (!data || data.length < PAGE_SIZE) break
  }
  return { rows, error: null }
}

function lineSearchText(line: any, ocLines: any[]): string {
  const src = ocLines[Number(line?.ocLineIndex)] ?? {}
  return [
    line?.productCode ?? src.productCode,
    line?.description ?? ocLineDescription(src),
    line?.productName ?? src.productName,
  ]
    .filter(Boolean)
    .join(' ')
}

// GET /api/invoices[?orderId=...] — saved Invoices and drafts (read-only; issues nothing).
// Each Invoice appears once, as its latest saved version; earlier versions live in History.
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const orderId = request.nextUrl.searchParams.get('orderId')
  const service = getInvoiceServiceClient()

  const { rows, error } = await fetchAllRows((from, to) => {
    let query = service
      .from('invoices')
      .select(
        'id, order_id, oc_number, customer_name, status, creation_mode, numbering_mode, manual_invoice_number, invoice_number, invoice_date, amendment_number, grand_total, currency, lines, amounts, created_at, updated_at',
      )
      .order('updated_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to)
    if (orderId) query = query.eq('order_id', orderId)
    return query
  })
  if (error) {
    if (isMissingInvoiceTable(error)) {
      return NextResponse.json({ invoices: [], setupRequired: true, message: INVOICE_TABLE_MISSING_MESSAGE })
    }
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  // Recorded payments (table comes from scripts/149; treated as none until it exists).
  const paidByInvoice = new Map<string, number>()
  const issuedIds = new Set(rows.filter((r) => r.status === 'issued').map((r) => r.id as string))
  if (issuedIds.size > 0) {
    const payments = await fetchAllRows((from, to) =>
      service.from('invoice_payments').select('invoice_id, amount').order('created_at').range(from, to),
    )
    if (!payments.error) {
      for (const p of payments.rows) {
        if (!issuedIds.has(p.invoice_id)) continue
        paidByInvoice.set(p.invoice_id, (paidByInvoice.get(p.invoice_id) ?? 0) + Number(p.amount ?? 0))
      }
    }
  }

  // OC line details so drafts (which store only line index + quantity) are searchable by item too.
  const orderIds = Array.from(new Set(rows.map((r) => r.order_id as string)))
  const ocLinesByOrder = new Map<string, any[]>()
  for (let i = 0; i < orderIds.length; i += 100) {
    const { data: orders } = await service.from('orders').select('id, line_items').in('id', orderIds.slice(i, i + 100))
    for (const o of orders ?? []) ocLinesByOrder.set(o.id, Array.isArray(o.line_items) ? o.line_items : [])
  }

  const invoices = rows.map(({ lines, amounts, ...rest }) => {
    const lineList: any[] = Array.isArray(lines) ? lines : []
    const ocLines = ocLinesByOrder.get(rest.order_id) ?? []
    const advanceApplied = Number(amounts?.advanceApplied ?? 0)
    const paid = Math.round((paidByInvoice.get(rest.id) ?? 0) * 100) / 100
    return {
      ...rest,
      line_count: lineList.length,
      search_text: lineList.map((l) => lineSearchText(l, ocLines)).join(' '),
      advance_applied: rest.status === 'issued' ? advanceApplied : 0,
      paid_total: rest.status === 'issued' ? paid : 0,
      outstanding: rest.status === 'issued' ? outstandingBalance(rest.grand_total, advanceApplied, paid) : null,
    }
  })
  return NextResponse.json({ invoices })
}

// POST /api/invoices — save a new draft or create (issue) a new Invoice from an OC
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  const result = await saveInvoice(getInvoiceServiceClient(), user.id, body)
  return NextResponse.json(result.body, { status: result.status })
}
