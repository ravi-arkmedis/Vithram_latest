import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import { INVOICE_TABLE_MISSING_MESSAGE, getInvoiceServiceClient, loadOrderAvailability } from '@/lib/invoice-server'
import { totalRemaining } from '@/lib/invoice-calc'

// GET /api/invoices/availability?orderId=... — read-only: the OC's saved details and
// Ordered / Already Invoiced / Remaining quantity per line. Drafts are never counted.
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const orderId = request.nextUrl.searchParams.get('orderId')
  if (!orderId) return NextResponse.json({ error: 'orderId is required.' }, { status: 400 })

  const service = getInvoiceServiceClient()
  // Amending: the Invoice being amended is left out so its own quantities stay selectable.
  const excludeInvoiceId = request.nextUrl.searchParams.get('excludeInvoiceId') || undefined
  const loaded = await loadOrderAvailability(service, orderId, excludeInvoiceId)
  if ('error' in loaded) {
    const status = loaded.notFound ? 404 : loaded.error === INVOICE_TABLE_MISSING_MESSAGE ? 503 : 500
    return NextResponse.json({ error: loaded.error }, { status })
  }

  const { order, lines, issued, prior } = loaded
  const remaining = totalRemaining(lines)
  return NextResponse.json({
    // The OC's saved record (not the displayed PDF) prefills the preparation page.
    order,
    prior,
    lines,
    issuedCount: issued.length,
    hasInvoicedQuantity: lines.some((l) => l.invoicedQty > 0),
    totalRemaining: remaining,
    canCreate: remaining > 0,
  })
}
