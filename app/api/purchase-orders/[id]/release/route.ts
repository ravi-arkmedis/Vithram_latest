import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import { getPoServiceClient, validateForRelease, validateManualItems } from '@/lib/purchase-orders'
import { logPoHistory } from '@/lib/po-history'

// POST /api/purchase-orders/[id]/release
// Releases the SAVED Draft (or a legacy Planned PO). The record, not the open form, is validated.
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const service = getPoServiceClient()

  const { data: po, error: fetchErr } = await service
    .from('purchase_orders')
    .select('*')
    .eq('id', id)
    .maybeSingle()

  if (fetchErr) return NextResponse.json({ error: fetchErr.message }, { status: 500 })
  if (!po) return NextResponse.json({ error: 'Purchase order not found' }, { status: 404 })

  if (po.status !== 'Draft' && po.status !== 'Planned') {
    return NextResponse.json({ error: `A ${po.status} purchase order cannot be released.` }, { status: 409 })
  }


  // Legacy "Planned" POs pre-date supplier selection / the items table and keep their old rules.
  const isDraft = po.status === 'Draft'
  const validationError = validateForRelease(po, isDraft)
  if (validationError) return NextResponse.json({ error: validationError }, { status: 400 })

  if (isDraft) {
    try {
      const itemError = await validateManualItems(service, po, true)
      if (itemError) return NextResponse.json({ error: itemError }, { status: 400 })
    } catch (e: any) {
      return NextResponse.json({ error: e.message ?? 'Could not verify items' }, { status: 500 })
    }
  }

  if (po.source_type === 'Customer Shortage' || po.source_type === 'Stock Replenishment') {
    const {data:released,error:linkedError}=await service.rpc('release_source_linked_purchase_order',{
      p_po_id:id,p_actor:user.id
    })
    if(linkedError)return NextResponse.json({error:linkedError.message},{status:409})
    await logPoHistory(service,{poId:id,userId:user.id,action:'PO Released',remarks:'Verified source-linked PO released.',amendmentNo:po.amendment_no??0})
    return NextResponse.json({purchaseOrder:released})
  }

  const { data: released, error: updateErr } = await service
    .from('purchase_orders')
    .update({
      status: 'Released',
      released_at: new Date().toISOString(),
      released_by: user.id,
      updated_by: user.id,
    })
    .eq('id', id)
    .in('status', ['Draft', 'Planned'])
    .select()
    .maybeSingle()

  if (updateErr) return NextResponse.json({ error: updateErr.message }, { status: 500 })
  if (!released) {
    return NextResponse.json({ error: 'This purchase order was already released or changed.' }, { status: 409 })
  }
  await logPoHistory(service, {
    poId: id,
    userId: user.id,
    action: 'PO Released',
    remarks: 'PO released to supplier.',
    amendmentNo: released.amendment_no ?? 0,
  })
  return NextResponse.json({ purchaseOrder: released })
}
