import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { loadPoReceiptContext, checkPoReceiptSourceSafety } from '@/lib/grn-receipts'
import { getPoPreviousGrns } from '@/lib/grn-previous'

// GET /api/grn/po-lines?po_id=...&exclude_grn_id=...
// Items of a Purchase Order with PO qty, previously received (created GRNs only, drafts excluded),
// remaining to receive and the QC Required flag from Item Master.
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const poId = searchParams.get('po_id')
  const excludeGrnId = searchParams.get('exclude_grn_id')
  if (!poId) return NextResponse.json({ error: 'po_id is required' }, { status: 400 })

  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )

  try {
    const ctx = await loadPoReceiptContext(service, poId, excludeGrnId)
    if (!ctx) return NextResponse.json({ error: 'Purchase Order not found.' }, { status: 404 })
    const sourceSafety = await checkPoReceiptSourceSafety(service, ctx.po)
    const previous_grns = await getPoPreviousGrns(service, poId, excludeGrnId)
    return NextResponse.json({
      previous_grns,
      source_safety: sourceSafety,
      po: {
        id: ctx.po.id,
        po_number: ctx.po.po_number,
        status: ctx.po.status,
        supplier_name: ctx.po.supplier_name ?? null,
        supplier_code: ctx.po.supplier_code ?? null,
      },
      items: ctx.items,
    })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Failed to load PO items' }, { status: 500 })
  }
}
