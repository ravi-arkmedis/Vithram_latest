import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'

// GET /api/orders/from-quotation?id=<sales_quotations.id>
// Read-only. Returns one exact saved quotation version (the one the user opened)
// so the OC form can prefill itself. It creates nothing and changes no record;
// the numbered OC is only created when the user clicks Create Order.

function addressBlock(name: unknown, address: unknown): string {
  return [name, address]
    .map((v) => String(v ?? '').trim())
    .filter(Boolean)
    .join('\n')
}

export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const id = (request.nextUrl.searchParams.get('id') ?? '').trim()
  if (!id) return NextResponse.json({ error: 'Quotation id is required' }, { status: 400 })

  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
  const { data: q, error } = await service
    .from('sales_quotations')
    .select('*')
    .eq('id', id)
    .maybeSingle()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!q) return NextResponse.json({ error: 'Sales quotation not found' }, { status: 404 })

  let existingOrder: { id: string; order_number: string } | null = null
  if (q.order_id) {
    const { data } = await service
      .from('orders')
      .select('id, order_number')
      .eq('id', q.order_id)
      .maybeSingle()
    existingOrder = data ?? { id: String(q.order_id), order_number: '' }
  }

  return NextResponse.json({
    quotation: {
      id: String(q.id),
      sq_number: q.sq_number ?? '',
      amendment: q.amendment ?? '0',
      sq_date: q.sq_date ?? '',
      is_latest: q.is_latest !== false,
      rows: Array.isArray(q.rows) ? q.rows : [],
      payment_terms: (q.payment_terms_footer ?? q.payment_terms) ?? '',
      delivery_date: q.delivery_date ?? '',
      round_off_mode: q.round_off_mode ?? null,
      discount_type: q.discount_type ?? null,
      discount_value: q.discount_value ?? null,
      attachment_count: Array.isArray(q.attachments) ? q.attachments.length : 0,
    },
    customerName: String(q.buyer_name ?? ''),
    billingAddress: addressBlock(q.buyer_name, q.buyer_address),
    shippingAddress: addressBlock(q.delivery_name, q.delivery_address),
    existingOrder,
  })
}
