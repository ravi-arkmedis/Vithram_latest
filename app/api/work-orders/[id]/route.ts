import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { DIRECT_MANUAL_SOURCE, todayInIst } from '@/lib/work-order-header'
import { recordWoEvent } from '@/lib/work-order-history'
import { prepareWoInstruction } from '@/lib/work-order-instruction'
import { saveFixedOperationRows } from '@/lib/work-order-routing'
import { MATERIAL_SETUP_HINT } from '@/lib/work-order-materials'
import { deriveWoCapabilities, evaluateWoLocks, isDraftStatus } from '@/lib/work-order-lifecycle'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// GET /api/work-orders/[id] — fetch a single work order by id or wo_number.
//   ?version=N returns that saved amendment (read-only). The response also carries what the
//   current version may still do (edit / amend / hold / resume / cancel) and the version list.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const service = getServiceClient()

  // Try by UUID first, then fall back to wo_number
  let query = service.from('work_orders').select('*')
  query = UUID_RE.test(id) ? query.eq('id', id) : query.eq('wo_number', id)

  const { data, error } = await query.single()

  if (error) return NextResponse.json({ error: error.message }, { status: 404 })

  const currentNo = Number(data.amendment_no ?? 0)
  const locks = await evaluateWoLocks(service, data)
  const capabilities = deriveWoCapabilities(data, locks)

  // Superseded versions (empty until script 157 has been run).
  const { data: versionRows } = await service
    .from('work_order_versions')
    .select('amendment_no, superseded_at, reason')
    .eq('wo_id', data.id)
    .order('amendment_no', { ascending: true })
  const versions = [
    ...(versionRows ?? []).map((v: any) => ({ amendment_no: Number(v.amendment_no), superseded_at: v.superseded_at, reason: v.reason })),
    { amendment_no: currentNo, superseded_at: null, reason: null },
  ]

  let workOrder = data
  let viewedNo = currentNo
  const versionParam = request.nextUrl.searchParams.get('version')
  if (versionParam !== null && versionParam !== '' && Number(versionParam) !== currentNo) {
    const n = Number(versionParam)
    const { data: snap } = Number.isInteger(n)
      ? await service.from('work_order_versions').select('snapshot').eq('wo_id', data.id).eq('amendment_no', n).maybeSingle()
      : { data: null }
    if (!snap?.snapshot) return NextResponse.json({ error: `Amendment ${versionParam} was not found for this work order.` }, { status: 404 })
    workOrder = snap.snapshot
    viewedNo = n
  }

  // Resolve the exact saved Stock Need even after release has removed it from
  // the eligible-source picker. This is display-only; it never unlocks a need.
  let savedStockNeedNo: string | null = null
  if (workOrder.source_type === 'Stock Order' && workOrder.stock_need_id) {
    const { data: savedNeed, error: savedNeedError } = await service
      .from('min_max_stock_needs')
      .select('stock_need_no')
      .eq('id', workOrder.stock_need_id)
      .maybeSingle()
    if (savedNeedError) return NextResponse.json({ error: savedNeedError.message }, { status: 500 })
    savedStockNeedNo = savedNeed?.stock_need_no ?? null
  }

  return NextResponse.json({
    workOrder: { ...workOrder, saved_stock_need_no: savedStockNeedNo },
    meta: {
      currentAmendmentNo: currentNo,
      viewedAmendmentNo: viewedNo,
      isCurrent: viewedNo === currentNo,
      versions,
      capabilities,
      lockReasons: locks.reasons,
    },
  })
}

// PUT /api/work-orders/[id] — edit a Draft work order and save it again as Draft or Release it.
// The record is updated in place (no duplicate is created); Work Order No. never changes.
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json().catch(() => ({}))
  const service = getServiceClient()

  const { data: existing, error: loadErr } = await service.from('work_orders').select('*').eq('id', id).maybeSingle()
  if (loadErr) return NextResponse.json({ error: loadErr.message }, { status: 500 })
  if (!existing) return NextResponse.json({ error: 'Work order not found.' }, { status: 404 })
  if (!isDraftStatus(existing.status)) {
    return NextResponse.json(
      { error: `Only a Draft work order can be edited. This work order is ${existing.status}.` },
      { status: 409 },
    )
  }

  const requestedStatus = body.status || 'Draft'
  if (requestedStatus !== 'Draft' && requestedStatus !== 'Released') {
    return NextResponse.json({ error: 'A Draft work order can only be saved as Draft or Released.' }, { status: 400 })
  }

  const woDate: string = body.wo_date || existing.wo_date || todayInIst()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(woDate) || Number.isNaN(Date.parse(woDate))) {
    return NextResponse.json({ error: 'WO Date is not a valid date.' }, { status: 400 })
  }
  if (woDate > todayInIst()) {
    return NextResponse.json({ error: 'WO Date cannot be in the future. Select today or an earlier date.' }, { status: 400 })
  }

  const sourceType = body.source_type || null
  const isDirectManual = sourceType === DIRECT_MANUAL_SOURCE
  const linkedSource = sourceType === 'Customer Shortage' || sourceType === 'Stock Order'
  const creationReason = String(body.creation_reason ?? '').trim()
  if (isDirectManual && requestedStatus === 'Released' && !creationReason) {
    return NextResponse.json({ error: 'Reason for Creating Work Order is required to release a Direct / Manual work order.' }, { status: 400 })
  }

  const prepared = await prepareWoInstruction(service, body, { requestedStatus, existing })
  if ('error' in prepared) return NextResponse.json({ error: prepared.error }, { status: prepared.status })

  const { data, error } = await service
    .from('work_orders')
    .update({
      wo_date: woDate,
      status: linkedSource ? 'Draft' : requestedStatus,
      source_type: sourceType,
      order_id: isDirectManual || sourceType === 'Stock Order' ? null : (body.order_id || null),
      customer_shortage_need_id: sourceType === 'Customer Shortage' ? (body.customer_shortage_need_id || null) : null,
      stock_need_id: sourceType === 'Stock Order' ? (body.stock_need_id || null) : null,
      bom_line_no: sourceType === 'Stock Order' ? null : (body.bom_line_no || null),
      ...(creationReason || existing.creation_reason ? { creation_reason: creationReason || null } : {}),
      ...prepared.values,
      operations: prepared.values.operations,
      updated_by: user.id,
    })
    .eq('id', id)
    .eq('status', 'Draft')
    .select()
    .maybeSingle()

  if (error) {
    if (/raw_materials/i.test(error.message)) {
      return NextResponse.json({ error: MATERIAL_SETUP_HINT }, { status: 400 })
    }
    if (/creation_reason/i.test(error.message)) {
      return NextResponse.json({ error: 'Creation reason needs database script 155_work_order_creation_header.sql to be run first.' }, { status: 400 })
    }
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  if (!data) {
    return NextResponse.json({ error: 'This work order is no longer a Draft, so it was not changed. Reload to see its current status.' }, { status: 409 })
  }

  if (linkedSource && requestedStatus === 'Released') {
    const {error:sourceError}=await service.rpc('release_source_linked_work_order',{p_wo_id:id,p_actor:user.id})
    if(sourceError)return NextResponse.json({error:`WO remains Draft; Release blocked: ${sourceError.message}`},{status:409})
    data.status='Released'
  }
  await recordWoEvent(service, {
    woId: id,
    userId: user.id,
    action: 'Draft Updated',
    reason: creationReason || null,
    details: `Draft ${data.wo_number} updated.`,
  })
  let fixedOperationsWarning: string | null = null
  if (requestedStatus === 'Released') {
    await recordWoEvent(service, {
      woId: id,
      userId: user.id,
      action: 'Released',
      details: `Work order ${data.wo_number} released.`,
    })
    const fixedErr = await saveFixedOperationRows(service, id, data.operations, user.id)
    if (fixedErr) fixedOperationsWarning = `The work order was released, but its fixed operation records could not be saved: ${fixedErr}`
  }
  return NextResponse.json({ workOrder: data, wo_number: data.wo_number, ...(fixedOperationsWarning ? { warning: fixedOperationsWarning } : {}) })
}
