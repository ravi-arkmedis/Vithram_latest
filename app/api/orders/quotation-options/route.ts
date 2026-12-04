import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'

// GET /api/orders/quotation-options?customerName=...
// Read-only. Lists every saved quotation version (original + amendments)
// that belongs to the given customer, so the OC form can offer a
// Quotation Number selector and a Quotation Amendment selector.

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`)
}

export async function GET(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const customerName = (new URL(request.url).searchParams.get('customerName') ?? '').trim()
  if (!customerName) return NextResponse.json({ quotations: [] })

  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )

  const { data, error } = await service
    .from('sales_quotations')
    .select('*')
    .ilike('buyer_name', escapeLike(customerName))
    .order('created_at', { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const wanted = customerName.toLowerCase()
  const quotations = (data ?? [])
    .filter((q: Record<string, unknown>) => String(q.buyer_name ?? '').trim().toLowerCase() === wanted)
    .map((q: Record<string, unknown>) => ({
      id: String(q.id),
      sq_number: (q.sq_number as string | null) ?? '',
      amendment: (q.amendment as string | null) ?? '0',
      sq_date: (q.sq_date as string | null) ?? '',
      is_latest: q.is_latest !== false,
      buyer_name: (q.buyer_name as string | null) ?? '',
      rows: Array.isArray(q.rows) ? q.rows : [],
      payment_terms: ((q.payment_terms_footer ?? q.payment_terms) as string | null) ?? '',
      delivery_date: (q.delivery_date as string | null) ?? '',
      round_off_mode: (q.round_off_mode as string | null) ?? null,
      attachment_count: Array.isArray(q.attachments) ? q.attachments.length : 0,
    }))
    .filter((q) => q.sq_number)

  return NextResponse.json({ quotations })
}
