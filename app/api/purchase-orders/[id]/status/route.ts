import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

const VALID_STATUSES = ['Draft', 'Planned', 'Released', 'Partially Received', 'Received', 'Cancelled', 'On Hold']

// PATCH /api/purchase-orders/[id]/status
// Body: { status: string }
//
// This only updates the PO's own header status (e.g. Draft -> Released).
// It deliberately does NOT touch inventory_items, even when moving to
// "Received" — actual stock increases must go through Goods Receipt
// (grn) + Quality Inspection acceptance (/api/qc, applyGrnAcceptanceToInventory),
// same as Work Orders and Job Orders. That keeps every inbound quantity
// gated behind a QC pass before it hits Inventory Levels.
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json()
  const newStatus: string = body.status

  if (!VALID_STATUSES.includes(newStatus)) {
    return NextResponse.json({ error: `Invalid status: ${newStatus}` }, { status: 400 })
  }

  const service = getServiceClient()

  const { data: po, error: fetchErr } = await service
    .from('purchase_orders')
    .select('*')
    .eq('id', id)
    .single()

  if (fetchErr || !po) {
    return NextResponse.json({ error: fetchErr?.message ?? 'PO not found' }, { status: 404 })
  }

  if (newStatus === 'Cancelled' && ['Customer Shortage', 'Stock Replenishment'].includes(String(po.source_type))) {
    const reason = String(body.reason ?? '').trim()
    if (!reason) return NextResponse.json({ error: 'Cancellation reason is required.' }, { status: 400 })
    const { data, error } = await service.rpc('cancel_source_linked_purchase_order', {
      p_po_id: id, p_reason: reason, p_actor: user.id,
    })
    if (error) return NextResponse.json({ error: error.message }, { status: 409 })
    return NextResponse.json({ purchaseOrder: data })
  }

  // Release has its own rules and must go through /[id]/release; Planned is no longer a target.
  if (newStatus === 'Released') {
    return NextResponse.json({ error: 'Use the Release action to release a purchase order.' }, { status: 400 })
  }
  if (newStatus === 'Planned' || newStatus === 'Draft') {
    return NextResponse.json({ error: `Status cannot be set to ${newStatus} manually.` }, { status: 400 })
  }

  const { data: updatedPo, error: updateErr } = await service
    .from('purchase_orders')
    .update({ status: newStatus, updated_by: user.id })
    .eq('id', id)
    .select()
    .single()

  if (updateErr) {
    return NextResponse.json({ error: updateErr.message }, { status: 500 })
  }

  return NextResponse.json({ purchaseOrder: updatedPo })
}
