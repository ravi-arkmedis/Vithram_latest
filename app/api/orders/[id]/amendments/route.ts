import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { getOcAmendBlock } from '@/lib/oc-amend-guard'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/orders/[id]/amendments — saved OC versions (read-only) + whether Amend OC is allowed.
// Orders that were never amended return no versions; the caller treats the live order as the original.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const service = getServiceClient()

  const [{ data: order, error: orderErr }, block, versionsRes] = await Promise.all([
    service.from('orders').select('id, order_number, oc_amendment_number').eq('id', id).maybeSingle(),
    getOcAmendBlock(service, id),
    service
      .from('order_amendments')
      .select('amendment_number, snapshot, created_by, created_at')
      .eq('order_id', id)
      .order('amendment_number', { ascending: true }),
  ])

  if (orderErr) return NextResponse.json({ error: orderErr.message }, { status: 500 })
  if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 })

  // Table not created yet: behave as "no amendments" so the OC preview keeps working.
  const versionRows = versionsRes.error ? [] : (versionsRes.data ?? [])

  const creatorIds = Array.from(new Set(versionRows.map((v: any) => v.created_by).filter(Boolean))) as string[]
  let names: Record<string, string> = {}
  if (creatorIds.length > 0) {
    const { data: profiles } = await service.from('profiles').select('id, name').in('id', creatorIds)
    names = Object.fromEntries((profiles ?? []).map((p: any) => [p.id, p.name]))
  }

  return NextResponse.json({
    currentAmendmentNumber: Number(order.oc_amendment_number ?? 0),
    blocked: block.blocked,
    reason: block.reason,
    versions: versionRows.map((v: any) => ({
      amendment_number: v.amendment_number,
      created_at: v.created_at,
      created_by_name: v.created_by ? (names[v.created_by] ?? null) : null,
      order: v.snapshot,
    })),
  })
}
