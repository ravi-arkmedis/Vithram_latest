import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import {
  DIRECT_MANUAL_SOURCE,
  WO_NUMBER_MAX_LENGTH,
  findWoNumberClash,
  normalizeWoNumberMode,
  todayInIst,
} from '@/lib/work-order-header'
import {
  checkWoQtyFormat,
  computeShortageQty,
  resolveWoComponent,
  type ResolvedWoComponent,
} from '@/lib/work-order-component'
import { recordWoEvent } from '@/lib/work-order-history'
import { MATERIAL_SETUP_HINT, prepareWoMaterials } from '@/lib/work-order-materials'
import {
  computeEstimatedHours,
  resolveComponentRouting,
  saveFixedOperationRows,
  snapshotOperations,
  type WoRoutingResolution,
} from '@/lib/work-order-routing'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/work-orders — list work orders with optional search/status/pagination
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const search    = searchParams.get('search')    ?? ''
  const status    = searchParams.get('status')    ?? ''
  const page      = Math.max(1, parseInt(searchParams.get('page')      ?? '1', 10))
  const page_size = Math.max(1, parseInt(searchParams.get('page_size') ?? '50', 10))

  const service = getServiceClient()
  let query = service
    .from('work_orders')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })

  if (status && status !== 'all') {
    query = query.eq('status', status)
  }

  if (search) {
    query = query.or(
      `wo_number.ilike.%${search}%,component_name.ilike.%${search}%,component_code.ilike.%${search}%,customer_order_no.ilike.%${search}%,customer_name.ilike.%${search}%`
    )
  }

  const from = (page - 1) * page_size
  const to   = from + page_size - 1
  query = (query as any).range(from, to)

  const { data, error, count } = await query

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ workOrders: data ?? [], total: count ?? 0 })
}

// POST /api/work-orders — create a new work order
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const service = getServiceClient()

  const {
    wo_date, status, priority,
    source_type, order_id, customer_order_no, customer_name, bom_line_no,
    inventory_item_id, component_code, component_name, component_category,
    drawing_no, revision_no, uom, make_buy, qc_required, qc_status,
    required_qty, available_qty, shortage_qty, work_order_qty, completed_qty, rejected_qty,
    planning_owner_id, production_owner_id, planned_start_date, target_completion_date,
    notes,
  } = body

  // ── Header validation (Sections 1 & 2) ─────────────────────────────────────
  // Creation can only ever produce Draft or Released; later statuses come from their own actions.
  const requestedStatus = status || 'Draft'
  if (requestedStatus !== 'Draft' && requestedStatus !== 'Released') {
    return NextResponse.json({ error: 'A new work order can only be saved as Draft or Released.' }, { status: 400 })
  }

  const woDate: string = wo_date || todayInIst()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(woDate) || Number.isNaN(Date.parse(woDate))) {
    return NextResponse.json({ error: 'WO Date is not a valid date.' }, { status: 400 })
  }
  if (woDate > todayInIst()) {
    return NextResponse.json({ error: 'WO Date cannot be in the future. Select today or an earlier date.' }, { status: 400 })
  }

  const isDirectManual = source_type === DIRECT_MANUAL_SOURCE
  const linkedSource = source_type === 'Stock Order' || source_type === 'Customer Shortage'
  const creationReason = String(body.creation_reason ?? '').trim()
  if (isDirectManual && requestedStatus === 'Released' && !creationReason) {
    return NextResponse.json({ error: 'Reason for Creating Work Order is required to release a Direct / Manual work order.' }, { status: 400 })
  }

  // Component (Section 3): the Item must be an Active Production-method Inventory Item.
  // Details always come from Inventory — values typed or posted by the client are ignored.
  let component: ResolvedWoComponent | null = null
  if (inventory_item_id) {
    const resolved = await resolveWoComponent(service, String(inventory_item_id))
    if (resolved.error || !resolved.component) {
      return NextResponse.json({ error: resolved.error ?? 'Invalid component.' }, { status: resolved.status ?? 400 })
    }
    component = resolved.component
  } else if (requestedStatus === 'Released') {
    return NextResponse.json({ error: 'Select an eligible component Item to release a work order.' }, { status: 400 })
  }

  // Quantity (Section 4): Work Order Qty is entered manually. Blank / zero is an incomplete
  // value a Draft may keep; Release needs a quantity greater than zero. It is never derived
  // from, or limited by, stock, shortage, BOM or Planning.
  const woQty = work_order_qty === '' || work_order_qty === null || work_order_qty === undefined
    ? 0
    : Number(work_order_qty)
  const qtyFormatError = checkWoQtyFormat(woQty)
  if (qtyFormatError) {
    return NextResponse.json({ error: qtyFormatError }, { status: 400 })
  }
  if (requestedStatus === 'Released' && !(woQty > 0)) {
    return NextResponse.json({ error: 'Work Order Qty must be greater than zero to release a work order.' }, { status: 400 })
  }

  // Routing (Section 5): resolved from the Component Routing Master for the selected component.
  // Any routing / operation / estimate values posted by the client are ignored. Release needs a
  // valid applicable routing with ordered operations; an incomplete Draft is kept without one.
  let routingResolution: WoRoutingResolution | null = null
  if (component) {
    routingResolution = await resolveComponentRouting(
      service,
      component.inventory_item_id,
      component.component_code,
      String(body.routing_id ?? '').trim() || null,
    )
    if (requestedStatus === 'Released' && (!routingResolution.routing || routingResolution.error)) {
      return NextResponse.json({ error: routingResolution.error ?? 'No applicable routing could be resolved for the selected component.' }, { status: 400 })
    }
  }
  const resolvedRouting = routingResolution && !routingResolution.error ? routingResolution.routing : null
  const routingOperations = resolvedRouting && routingResolution ? routingResolution.operations : []
  const routingEstimatedHours = resolvedRouting && routingResolution
    ? computeEstimatedHours(woQty, routingResolution.total_std_min, routingResolution.total_setup_min, routingOperations.length)
    : null

  // Planning Details (Section 6): Planning Owner is always optional. Production Owner and both
  // planned dates may stay blank in a Draft but are required to release. Dates are manual
  // planning commitments — never calculated, defaulted or treated as actual execution.
  const planningOwnerId = String(planning_owner_id ?? '').trim()
  const productionOwnerId = String(production_owner_id ?? '').trim()
  const plannedStart = String(planned_start_date ?? '').trim()
  const targetCompletion = String(target_completion_date ?? '').trim()
  const isValidDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
  if (plannedStart && !isValidDate(plannedStart)) {
    return NextResponse.json({ error: 'Planned Start Date is not a valid date.' }, { status: 400 })
  }
  if (targetCompletion && !isValidDate(targetCompletion)) {
    return NextResponse.json({ error: 'Target Completion Date is not a valid date.' }, { status: 400 })
  }
  if (requestedStatus === 'Released') {
    if (!productionOwnerId) {
      return NextResponse.json({ error: 'Production Owner is required to release a work order.' }, { status: 400 })
    }
    if (!plannedStart) {
      return NextResponse.json({ error: 'Planned Start Date is required to release a work order.' }, { status: 400 })
    }
    if (!targetCompletion) {
      return NextResponse.json({ error: 'Target Completion Date is required to release a work order.' }, { status: 400 })
    }
    if (targetCompletion < plannedStart) {
      return NextResponse.json({ error: 'Target Completion Date must be on or after the Planned Start Date.' }, { status: 400 })
    }
  }
  const ownerIds = [planningOwnerId, productionOwnerId].filter(Boolean)
  if (ownerIds.length > 0) {
    const { data: foundOwners, error: ownerError } = await service.from('profiles').select('id').in('id', ownerIds)
    if (ownerError) return NextResponse.json({ error: ownerError.message }, { status: 500 })
    const foundIds = new Set((foundOwners ?? []).map((p: { id: string }) => p.id))
    if (planningOwnerId && !foundIds.has(planningOwnerId)) {
      return NextResponse.json({ error: 'The selected Planning Owner is not a valid user.' }, { status: 400 })
    }
    if (productionOwnerId && !foundIds.has(productionOwnerId)) {
      return NextResponse.json({ error: 'The selected Production Owner is not a valid user.' }, { status: 400 })
    }
  }

  // Raw Materials (Section 8): a Draft may be incomplete, Release needs a complete plan of
  // Raw Material Items. Saving or releasing never reserves or moves stock.
  const materials = await prepareWoMaterials(service, body.raw_materials, requestedStatus === 'Released', null)
  if ('error' in materials) {
    return NextResponse.json({ error: materials.error }, { status: materials.status })
  }

  // Work Order No.: automatic uses the existing DB trigger; manual is user-defined.
  const woNumberMode = normalizeWoNumberMode(body.wo_number_mode)
  let woNumber = ''
  if (woNumberMode === 'manual') {
    woNumber = String(body.manual_wo_number ?? '').trim()
    if (!woNumber) {
      return NextResponse.json({ error: 'Enter a Work Order No., or switch to Automatic.' }, { status: 400 })
    }
    if (woNumber.length > WO_NUMBER_MAX_LENGTH) {
      return NextResponse.json({ error: `Work Order No. must be ${WO_NUMBER_MAX_LENGTH} characters or fewer.` }, { status: 400 })
    }
    const { clash, error: clashError } = await findWoNumberClash(service, woNumber)
    if (clashError) return NextResponse.json({ error: clashError }, { status: 500 })
    if (clash) {
      return NextResponse.json({ error: `Work Order No. "${woNumber}" already belongs to another work order. Enter a different number.` }, { status: 409 })
    }
  }

  const { data, error } = await service
    .from('work_orders')
    .insert({
      wo_number: woNumber, // empty string => trigger fills the automatic number
      wo_date:   woDate,
      status:    linkedSource ? 'Draft' : requestedStatus,
      priority:  priority  || 'Medium',

      // Only written when needed so creation keeps working before script 155 is run.
      ...(woNumberMode === 'manual' ? { wo_number_mode: 'manual' } : {}),
      ...(creationReason ? { creation_reason: creationReason } : {}),
      // Only written when a plan exists so creation keeps working before script 160 is run.
      ...(materials.rows.length > 0 ? { raw_materials: materials.rows } : {}),

      source_type:       source_type       || null,
      // Direct / Manual references are plain text only — never a real order link.
      order_id:          isDirectManual || source_type === 'Stock Order' ? null : (order_id || null),
      customer_order_no: customer_order_no || null,
      customer_name:     customer_name     || null,
      bom_line_no:       source_type === 'Stock Order' ? null : (bom_line_no || null),
      customer_shortage_need_id: source_type === 'Customer Shortage' ? (body.customer_shortage_need_id || null) : null,
      stock_need_id: source_type === 'Stock Order' ? (body.stock_need_id || null) : null,

      inventory_item_id:  component?.inventory_item_id  ?? null,
      component_code:     component?.component_code     ?? null,
      component_name:     component?.component_name     ?? null,
      component_category: component?.component_category ?? null,
      uom:                component?.uom                ?? null,
      qc_required:        component?.qc_required        ?? 'No',
      // Make / Buy, QC Status and Drawing / Revision are no longer captured at creation;
      // the existing column defaults apply.

      required_qty:   Number(required_qty)   || 0,
      // Current Stock / Shortage Qty always come from Inventory, never from posted values.
      available_qty:  component?.current_stock ?? 0,
      shortage_qty:   component ? (computeShortageQty(component.current_stock, component.min_level) ?? 0) : 0,
      work_order_qty: woQty,
      // Execution quantities are not captured at creation; they start at zero and are
      // tracked later through Work Order Operations and linked execution records.
      completed_qty:  0,
      rejected_qty:   0,

      // Routing identity, operations and estimate are resolved on the server and frozen here.
      routing_id:         resolvedRouting?.id ?? null,
      routing_code:       resolvedRouting?.routing_code ?? null,
      routing_name:       resolvedRouting ? (resolvedRouting.component_name ?? null) : null,
      routing_revision:   resolvedRouting?.revision ?? null,
      total_operations:   routingOperations.length,
      estimated_hours:    routingEstimatedHours ?? 0,

      planning_owner_id:      planningOwnerId   || null,
      production_owner_id:    productionOwnerId || null,
      planned_start_date:     plannedStart      || null,
      target_completion_date: targetCompletion  || null,

      // Vendor / Supplier is chosen per outsourced Job Order, not on the Work Order.
      // The existing party_* columns are left untouched (historical data stays readable).

      workflow_status: 'draft',
      operations:      snapshotOperations(routingOperations, component?.qc_required),
      notes:           notes || null,
      created_by:      user.id,
      updated_by:      user.id,
    })
    .select()
    .single()

  if (error) {
    if (error.code === '23505' && /wo_number/i.test(error.message)) {
      return NextResponse.json({ error: `Work Order No. "${woNumber}" already belongs to another work order. Enter a different number.` }, { status: 409 })
    }
    if (/raw_materials/i.test(error.message)) {
      return NextResponse.json({ error: MATERIAL_SETUP_HINT }, { status: 400 })
    }
    if (/wo_number_mode|creation_reason/i.test(error.message)) {
      return NextResponse.json({ error: 'Manual Work Order numbering and creation reason need database script 155_work_order_creation_header.sql to be run first.' }, { status: 400 })
    }
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  if (requestedStatus === 'Released' && linkedSource) {
    const {error:releaseErr}=await service.rpc('release_source_linked_work_order',{p_wo_id:data.id,p_actor:user.id})
    if(releaseErr)return NextResponse.json({error:`WO saved as Draft but Release was rejected: ${releaseErr.message}`,draft_id:data.id},{status:409})
    data.status='Released'
  }
  // History (Section 10): events are written only now that the save has really succeeded.
  // A history failure never undoes or blocks the work order that was just created.
  await recordWoEvent(service, {
    woId: data.id,
    userId: user.id,
    action: 'Created',
    reason: creationReason || null,
    details: `Work order ${data.wo_number} created as ${requestedStatus}.`,
  })
  let fixedOperationsWarning: string | null = null
  if (requestedStatus === 'Released') {
    await recordWoEvent(service, {
      woId: data.id,
      userId: user.id,
      action: 'Released',
      details: `Work order ${data.wo_number} released.`,
    })
    // The released route is fixed here, from the Work Order's own frozen operations.
    const fixedErr = await saveFixedOperationRows(service, data.id, data.operations, user.id)
    if (fixedErr) fixedOperationsWarning = `The work order was released, but its fixed operation records could not be saved: ${fixedErr}`
  }
  return NextResponse.json({ workOrder: data, wo_number: data.wo_number, ...(fixedOperationsWarning ? { warning: fixedOperationsWarning } : {}) })
}

// PATCH /api/work-orders — update a work order
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.id) return NextResponse.json({ error: 'id is required' }, { status: 400 })

  const service = getServiceClient()
  const { id, ...fields } = body
  const { data, error } = await service
    .from('work_orders')
    .update({ ...fields, updated_by: user.id })
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ workOrder: data })
}
