import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

// GET /api/purchase-orders/check-number?po_number=ABC-1 — is this PO No. already used by another PO?
// Amendments keep their original PO number and live under the same PO record, so they never count as duplicates.
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const poNumber = (new URL(request.url).searchParams.get('po_number') ?? '').trim()
  if (!poNumber) return NextResponse.json({ exists: false })

  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
  const { data, error } = await service
    .from('purchase_orders')
    .select('id')
    .ilike('po_number', poNumber.replace(/[\\%_]/g, m => `\\${m}`))
    .limit(1)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ exists: !!data && data.length > 0 })
}
