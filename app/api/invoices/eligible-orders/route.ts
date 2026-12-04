import { createClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'
import { INVOICE_TABLE_MISSING_MESSAGE, getInvoiceServiceClient, isMissingInvoiceTable } from '@/lib/invoice-server'
import { buildLineAvailability, totalRemaining } from '@/lib/invoice-calc'

// GET /api/invoices/eligible-orders — read-only list backing the OC selector.
// Every saved OC is returned; `eligible` is false once all its quantities are invoiced.
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getInvoiceServiceClient()
  const [ordersRes, issuedRes] = await Promise.all([
    service
      .from('orders')
      .select('id, order_number, created_at, customer_name, line_items')
      .order('created_at', { ascending: false }),
    service.from('invoices').select('order_id, lines').eq('status', 'issued'),
  ])

  if (ordersRes.error) return NextResponse.json({ error: ordersRes.error.message }, { status: 500 })
  if (issuedRes.error) {
    if (isMissingInvoiceTable(issuedRes.error)) {
      return NextResponse.json({ error: INVOICE_TABLE_MISSING_MESSAGE }, { status: 503 })
    }
    return NextResponse.json({ error: issuedRes.error.message }, { status: 500 })
  }

  const issuedByOrder = new Map<string, Array<{ lines: unknown }>>()
  for (const inv of issuedRes.data ?? []) {
    const list = issuedByOrder.get(inv.order_id) ?? []
    list.push({ lines: inv.lines })
    issuedByOrder.set(inv.order_id, list)
  }

  const orders = (ordersRes.data ?? []).map((o) => {
    const lines = buildLineAvailability(o, issuedByOrder.get(o.id) ?? [])
    const remaining = totalRemaining(lines)
    const itemCount = Array.isArray(o.line_items) ? o.line_items.length : 0
    return {
      id: o.id,
      order_number: o.order_number,
      created_at: o.created_at,
      customer_name: o.customer_name,
      itemCount,
      remainingQty: remaining,
      eligible: remaining > 0,
      reason: itemCount === 0 ? 'No line items' : remaining > 0 ? '' : 'Fully invoiced',
    }
  }).map((o) => (o.itemCount === 0 ? { ...o, eligible: false } : o))

  return NextResponse.json({ orders })
}
