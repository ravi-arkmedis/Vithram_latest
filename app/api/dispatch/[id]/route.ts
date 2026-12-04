import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/dispatch/[id] — full detail: order + accessories + serial numbers + documents + timeline
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const service = getServiceClient()

  const [orderRes, accessoriesRes, serialsRes, documentsRes, timelineRes] = await Promise.all([
    service.from('dispatch_orders').select('*').eq('id', id).single(),
    service.from('dispatch_accessories').select('*').eq('dispatch_order_id', id).order('sort_order'),
    service.from('dispatch_serial_numbers').select('*').eq('dispatch_order_id', id).order('created_at'),
    service.from('dispatch_documents').select('*').eq('dispatch_order_id', id).order('created_at'),
    service.from('dispatch_timeline').select('*').eq('dispatch_order_id', id).order('occurred_at'),
  ])

  if (orderRes.error || !orderRes.data) {
    return NextResponse.json({ error: orderRes.error?.message ?? 'Not found' }, { status: 404 })
  }

  return NextResponse.json({
    order:       orderRes.data,
    accessories: accessoriesRes.data ?? [],
    serials:     serialsRes.data     ?? [],
    documents:   documentsRes.data   ?? [],
    timeline:    timelineRes.data    ?? [],
  })
}

// PATCH /api/dispatch/[id] — update status + log timeline
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json()
  const service = getServiceClient()
  const { status: newStatus, performed_by, timeline_notes, ...fields } = body

  const now = new Date().toISOString()

  // Auto-stamps for every step in the full status flow
  if (newStatus === 'Ready for Dispatch') fields.ready_for_dispatch_at = now
  if (newStatus === 'Packing')            fields.packing_at            = now
  if (newStatus === 'Dispatch Documents') fields.documents_at          = now
  if (newStatus === 'Transport')          fields.transport_at          = now
  if (newStatus === 'Dispatched') {
    fields.dispatched_at = now
    if (!fields.dispatch_date) fields.dispatch_date = now.split('T')[0]
  }
  if (newStatus === 'In Transit')  fields.in_transit_at  = now
  if (newStatus === 'Delivered') { fields.delivered_at   = now; fields.delivered_at_v2 = now }
  if (newStatus === 'Closed')      fields.closed_at      = now
  if (newStatus === 'Cancelled')   fields.cancelled_at   = now

  const { data, error } = await service
    .from('dispatch_orders')
    .update({ ...fields, status: newStatus ?? fields.status, updated_by: user.id, updated_at: now })
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Log to timeline
  if (newStatus) {
    await service.from('dispatch_timeline').insert({
      dispatch_order_id: id,
      status:            newStatus,
      occurred_at:       now,
      performed_by:      performed_by ?? user.email ?? user.id,
      notes:             timeline_notes ?? null,
    })
  }

  // If Dispatched, close the work order + advance CO stage
  if (newStatus === 'Dispatched') {
    if (data.work_order_id) {
      await service.from('work_orders').update({ status: 'Closed', updated_at: now }).eq('id', data.work_order_id)
    }
    if (data.order_id) {
      await service.from('orders').update({ current_stage: 'dispatch', updated_at: now }).eq('id', data.order_id)
    }
  }

  if (newStatus === 'Delivered' && data.order_id) {
    await service.from('orders').update({ current_stage: 'completed', status: 'completed', updated_at: now }).eq('id', data.order_id)
  }

  if (newStatus === 'Closed' && data.order_id) {
    await service.from('orders').update({ current_stage: 'closed', status: 'closed', updated_at: now }).eq('id', data.order_id)
  }

  return NextResponse.json({ order: data })
}
