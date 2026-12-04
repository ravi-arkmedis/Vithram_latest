import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import {
  AMENDABLE_STATUSES,
  getPoServiceClient,
  validateAmendmentAgainstReceipts,
  validateForRelease,
  validateManualItems,
} from '@/lib/purchase-orders'
import { logPoHistory } from '@/lib/po-history'
import { PO_HAS_GRN_MESSAGE, hasCreatedGrn } from '@/lib/po-delivery'

// POST /api/purchase-orders/[id]/amendment/release
// Archives the active version, applies the amendment draft to the PO and advances the amendment number.
// Until this succeeds the previous released version stays active for receipts.
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const service = getPoServiceClient()

  const { data: po, error: poErr } = await service
    .from('purchase_orders')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (poErr) return NextResponse.json({ error: poErr.message }, { status: 500 })
  if (!po) return NextResponse.json({ error: 'Purchase order not found' }, { status: 404 })

  if (!AMENDABLE_STATUSES.includes(po.status)) {
    return NextResponse.json({ error: `A ${po.status} purchase order cannot be amended.` }, { status: 409 })
  }

  try {
    if (await hasCreatedGrn(service, id)) {
      return NextResponse.json({ error: PO_HAS_GRN_MESSAGE }, { status: 409 })
    }
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? 'Could not verify receipts' }, { status: 500 })
  }

  const currentNo: number = po.amendment_no ?? 0

  const { data: draft } = await service
    .from('purchase_order_amendments')
    .select('*')
    .eq('po_id', id)
    .eq('status', 'Draft')
    .maybeSingle()
  if (!draft) return NextResponse.json({ error: 'There is no open amendment draft to release.' }, { status: 404 })
  if (draft.amendment_no !== currentNo + 1) {
    return NextResponse.json({ error: 'This amendment draft is out of date.' }, { status: 409 })
  }

  const content: Record<string, any> = draft.content ?? {}

  const releaseError = validateForRelease(content)
  if (releaseError) return NextResponse.json({ error: releaseError }, { status: 400 })

  try {
    const itemError = await validateManualItems(service, content, true)
    if (itemError) return NextResponse.json({ error: itemError }, { status: 400 })
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? 'Could not verify items' }, { status: 500 })
  }

  // Checked against receipts at the moment of release, so receipts posted while drafting are included.
  let receiptError: string | null
  try {
    receiptError = await validateAmendmentAgainstReceipts(service, id, content)
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? 'Could not verify receipts' }, { status: 500 })
  }
  if (receiptError) return NextResponse.json({ error: receiptError }, { status: 409 })

  // 1. Archive the version being replaced (unique per po_id + amendment_no, so a race fails here).
  const { data: version, error: versionErr } = await service
    .from('purchase_order_versions')
    .insert({
      po_id: id,
      amendment_no: currentNo,
      snapshot: po,
      released_at: po.released_at ?? po.updated_at ?? po.created_at,
      released_by: po.released_by ?? null,
    })
    .select('id')
    .single()
  if (versionErr) {
    return NextResponse.json({ error: 'This purchase order was amended by someone else. Reload and retry.' }, { status: 409 })
  }

  // 2. Apply the amendment to the active row, only if nobody advanced it meanwhile.
  const receivedQty = Number(po.received_qty) || 0
  const { data: updated, error: updateErr } = await service
    .from('purchase_orders')
    .update({
      ...content,
      pending_qty: Math.max(0, (Number(content.po_qty) || 0) - receivedQty),
      amendment_no: draft.amendment_no,
      released_at: new Date().toISOString(),
      released_by: user.id,
      updated_by: user.id,
    })
    .eq('id', id)
    .eq('amendment_no', currentNo)
    .in('status', AMENDABLE_STATUSES)
    .select()
    .maybeSingle()

  if (updateErr || !updated) {
    // The archive row is only valid if the swap happened; undo it. (Direct delete is blocked by the
    // read-only trigger for normal use, so a failed swap leaves it for manual cleanup.)
    await service.from('purchase_order_versions').delete().eq('id', version.id)
    return NextResponse.json(
      { error: updateErr?.message ?? 'This purchase order changed while releasing. Reload and retry.' },
      { status: updateErr ? 500 : 409 },
    )
  }

  // 3. Close the draft.
  await service
    .from('purchase_order_amendments')
    .update({ status: 'Released', released_at: new Date().toISOString(), released_by: user.id, updated_by: user.id })
    .eq('id', draft.id)

  await logPoHistory(service, {
    poId: id,
    userId: user.id,
    action: 'Amendment Released',
    remarks: `Amendment ${draft.amendment_no} released. Previous version (Amendment ${currentNo}) archived.`,
    amendmentNo: draft.amendment_no,
  })

  return NextResponse.json({ purchaseOrder: updated })
}
