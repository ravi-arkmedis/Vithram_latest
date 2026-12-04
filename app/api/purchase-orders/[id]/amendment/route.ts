import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import {
  AMENDABLE_STATUSES,
  DIRECT_SOURCE,
  buildPoContent,
  getPoServiceClient,
  isValidSourceType,
  validateManualItems,
} from '@/lib/purchase-orders'
import { logPoHistory, validateTerms } from '@/lib/po-history'
import { PO_HAS_GRN_MESSAGE, hasCreatedGrn } from '@/lib/po-delivery'

// POST /api/purchase-orders/[id]/amendment — start (or return) the open amendment draft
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

  const { data: existing } = await service
    .from('purchase_order_amendments')
    .select('*')
    .eq('po_id', id)
    .eq('status', 'Draft')
    .maybeSingle()
  if (existing) return NextResponse.json({ amendmentDraft: existing })

  // Start from the current released content so unchanged values carry over exactly.
  const content = buildPoContent(po)
  const { data: created, error: createErr } = await service
    .from('purchase_order_amendments')
    .insert({
      po_id: id,
      amendment_no: (po.amendment_no ?? 0) + 1,
      status: 'Draft',
      content: { ...content, po_date: po.po_date },
      created_by: user.id,
      updated_by: user.id,
    })
    .select()
    .single()

  if (createErr) return NextResponse.json({ error: createErr.message }, { status: 500 })
  await logPoHistory(service, {
    poId: id,
    userId: user.id,
    action: 'Amendment Draft Created',
    remarks: `Amendment ${created.amendment_no} draft created. Released amendment remains ${po.amendment_no ?? 0}.`,
    amendmentNo: created.amendment_no,
  })
  return NextResponse.json({ amendmentDraft: created })
}

// PATCH /api/purchase-orders/[id]/amendment — save the open amendment draft.
// The released PO row and its amendment number are not touched.
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json()

  if (body.source_type === 'Customer Shortage' && (body.selected_shortage_need_ids ?? []).some((id: unknown) => typeof id !== 'string')) return NextResponse.json({ error: 'Invalid shortage source reference.' }, {status:400})
  if (body.source_type && !isValidSourceType(body.source_type)) {
    return NextResponse.json({ error: `Invalid source type: ${body.source_type}` }, { status: 400 })
  }
  if (!body.po_date) return NextResponse.json({ error: 'PO Date is required.' }, { status: 400 })
  const termsError = validateTerms(body)
  if (termsError) return NextResponse.json({ error: termsError }, { status: 400 })

  const service = getPoServiceClient()

  try {
    const itemError = await validateManualItems(service, { ...body, source_type: body.source_type || DIRECT_SOURCE }, false)
    if (itemError) return NextResponse.json({ error: itemError }, { status: 400 })
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? 'Could not verify items' }, { status: 500 })
  }

  const { data: po } = await service
    .from('purchase_orders')
    .select('amendment_no, status')
    .eq('id', id)
    .maybeSingle()
  if (!po) return NextResponse.json({ error: 'Purchase order not found' }, { status: 404 })

  try {
    if (await hasCreatedGrn(service, id)) {
      return NextResponse.json({ error: PO_HAS_GRN_MESSAGE }, { status: 409 })
    }
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? 'Could not verify receipts' }, { status: 500 })
  }

  const { data: draft } = await service
    .from('purchase_order_amendments')
    .select('*')
    .eq('po_id', id)
    .eq('status', 'Draft')
    .maybeSingle()

  if (!draft || draft.amendment_no !== (po.amendment_no ?? 0) + 1) {
    return NextResponse.json(
      { error: 'This amendment draft is no longer open. Reload to see the current purchase order.' },
      { status: 409 },
    )
  }

  const { data: saved, error } = await service
    .from('purchase_order_amendments')
    .update({ content: buildPoContent(body, true), updated_by: user.id })
    .eq('id', draft.id)
    .eq('status', 'Draft')
    .select()
    .maybeSingle()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!saved) {
    return NextResponse.json({ error: 'This amendment draft is no longer open.' }, { status: 409 })
  }
  // A save made only as the first step of a release is not a separate "Saved Draft" event.
  if (new URL(request.url).searchParams.get('history') !== 'skip') {
    await logPoHistory(service, {
      poId: id,
      userId: user.id,
      action: 'Saved Draft',
      remarks: `Amendment ${saved.amendment_no} draft saved.`,
      amendmentNo: saved.amendment_no,
    })
  }
  return NextResponse.json({ amendmentDraft: saved })
}
