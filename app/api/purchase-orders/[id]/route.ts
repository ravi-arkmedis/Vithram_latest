import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import { getPoServiceClient } from '@/lib/purchase-orders'
import { getPoHistory } from '@/lib/po-history'
import {
  GRN_RECEIVABLE_PO_STATUSES,
  buildDeliveryItems,
  deliveryStatusOf,
  getGrnPresence,
  getReceivedByPo,
} from '@/lib/po-delivery'

// GET /api/purchase-orders/[id] — one PO plus its open amendment draft and archived versions
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const service = getPoServiceClient()

  const { data: po, error } = await service
    .from('purchase_orders')
    .select('*')
    .eq('id', id)
    .maybeSingle()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!po) return NextResponse.json({ error: 'Purchase order not found' }, { status: 404 })

  // These tables come from 111_purchase_order_draft_source_amendments.sql; fail soft if not yet created.
  const { data: amendmentDraft } = await service
    .from('purchase_order_amendments')
    .select('*')
    .eq('po_id', id)
    .eq('status', 'Draft')
    .maybeSingle()

  const { data: versions } = await service
    .from('purchase_order_versions')
    .select('id, amendment_no, released_at')
    .eq('po_id', id)
    .order('amendment_no', { ascending: false })

  const history = await getPoHistory(service, id)

  // ?version=N returns that archived version (read-only) in place of the active PO.
  const versionParam = new URL(request.url).searchParams.get('version')
  if (versionParam !== null && versionParam !== '' && Number.isInteger(Number(versionParam))) {
    const { data: archived } = await service
      .from('purchase_order_versions')
      .select('snapshot, amendment_no')
      .eq('po_id', id)
      .eq('amendment_no', Number(versionParam))
      .maybeSingle()
    if (!archived) return NextResponse.json({ error: 'Archived version not found' }, { status: 404 })
    return NextResponse.json({
      purchaseOrder: { ...(archived.snapshot ?? {}), id: po.id, po_number: po.po_number, amendment_no: archived.amendment_no },
      amendmentDraft: null,
      versions: versions ?? [],
      history,
      archivedVersion: true,
      delivery: null,
    })
  }

  // Delivery tracking is calculated from created GRNs only; a failed lookup just hides it.
  let delivery: Record<string, any> | null = null
  try {
    const received = (await getReceivedByPo(service, [id])).get(id) ?? {}
    const items = buildDeliveryItems(po, received)
    const presence = await getGrnPresence(service, id)
    delivery = {
      items,
      status: deliveryStatusOf(items),
      has_created_grn: presence.hasCreated,
      has_grn_draft: presence.hasDraft,
      can_create_grn: GRN_RECEIVABLE_PO_STATUSES.includes(po.status) && items.some((i) => i.remaining > 0),
    }
  } catch {
    delivery = null
  }

  return NextResponse.json({
    purchaseOrder: po,
    amendmentDraft: amendmentDraft ?? null,
    versions: versions ?? [],
    history,
    delivery,
  })
}
