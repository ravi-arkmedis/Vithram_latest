import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { JO_PRIORITIES, validateExpectedReturnDate, validateJoDate } from '@/lib/job-order-date'
import {
  DRAWING_REQUIRED_MESSAGE,
  JO_SETUP_HINT,
  buildReleaseSendFields,
  cancelSentJobOrderAtomically,
  sendJobOrderAtomically,
  recordWoJoSent,
  cleanDrawingRows,
  drawingsTableReady,
  getJoDrawings,
  getWoComponentInfo,
  getItemQcRequired,
  validateTransportTerms,
  getWoLinkedInfo,
  getWoOperationInfo,
  getWoReleaseDate,
  getWoRoutingRef,
  clearedOperationFields,
  hasCompleteDrawingRow,
  inheritedOperationFields,
  legacyDrawingPair,
  needsJoSetup,
  recordJoEvent,
  resolveJoQty,
  resolveWoOperationId,
  routingRefColumnsReady,
  saveJoDrawings,
  vendorWorkCentreBlockMessage,
  VENDOR_FIELDS,
  VENDOR_REQUIRED_MESSAGE,
  type JoMaterialSource,
  getJoMaterialSource,
  hasInheritedMaterialRows,
  materialReleaseBlockMessage,
  resolveVendorFields,
  sourceRowToMaterialInsert,
  vendorColumnReady,
  diffJoChanges,
  findSendingEventId,
  getCancelBlockMessage,
  getJoHistory,
  getJoNotes,
  snapshotVendorAddress,
  type JoHistoryChange,
} from '@/lib/job-order-server'
import { recordWoEvent } from '@/lib/work-order-history'
import { basicJoListStates, deriveJoListStates } from '@/lib/job-order-list-status'
import { todayInIst } from '@/lib/work-order-header'
import {
  getSavedLaterOp,
  resolveLaterOpSelection,
  saveLaterOpSelection,
  type LaterOpResolved,
} from '@/lib/job-order-later-op'
import {
  getReplacementNeeds,
  getReplacementMaterialSource,
  replacementReleaseBlockMessage,
  type ReplacementNeed,
  type ReplacementMaterialSource,
} from '@/lib/job-order-replacement'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/job-orders/[id] — fetch a single job order with its materials + attachments
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()

  const { data: jo, error: joErr } = await service
    .from('job_orders')
    .select(`
      *,
      work_orders ( wo_number ),
      orders ( order_number ),
      inventory_items (
        item_code, item_name,
        inventory_uoms ( abbreviation )
      )
    `)
    .eq('id', id)
    .single()

  if (joErr || !jo) {
    return NextResponse.json({ error: joErr?.message ?? 'Job order not found.' }, { status: 404 })
  }

  const { data: materials } = await service
    .from('job_order_materials')
    .select('*')
    .eq('job_order_id', id)
    .order('created_at', { ascending: true })

  const { data: attachmentsRaw } = await service
    .from('job_order_attachments')
    .select('*')
    .eq('job_order_id', id)
    .order('created_at', { ascending: true })

  const attachments = await Promise.all(
    (attachmentsRaw ?? []).map(async (a: any) => {
      const { data: signedData } = await service.storage
        .from('files')
        .createSignedUrl(a.file_path, 3600)
      return { ...a, signedUrl: signedData?.signedUrl ?? null }
    }),
  )

  // A Draft JO always shows the parent Work Order's current Section 2 values (so permitted WO
  // amendments appear without reselecting). A released JO shows what was saved at release.
  const joIsDraft = String(jo.status ?? 'Draft').trim().toLowerCase() === 'draft'
  const live = joIsDraft && jo.work_order_id ? (await getWoLinkedInfo(service, jo.work_order_id)).info : null

  const enriched = {
    ...jo,
    ...(live ?? {}),
    customer_order_no: live
      ? live.customer_order_no
      : (jo.customer_order_no ?? jo.orders?.order_number ?? null),
    wo_number:      jo.work_orders?.wo_number      ?? jo.work_order_id ?? null,
    order_number:   jo.orders?.order_number         ?? jo.order_id      ?? null,
    component_code: jo.inventory_items?.item_code   ?? jo.component_code,
    component_name: jo.inventory_items?.item_name   ?? jo.component_name,
    uom:            jo.inventory_items?.inventory_uoms?.abbreviation ?? jo.uom,
  }

  // Section 3: a Draft JO shows the parent Work Order's component, category, UOM and (for a normal
  // first JO) full Work Order Qty. A released JO shows exactly what was saved.
  let componentLive: Record<string, unknown> | null = null
  if (joIsDraft && jo.work_order_id) {
    const comp = (await getWoComponentInfo(service, jo.work_order_id)).info
    if (comp) {
      const qcLive = await getItemQcRequired(service, comp.inventory_item_id)
      const qty = await resolveJoQty(service, {
        workOrderId: jo.work_order_id,
        workOrderQty: comp.work_order_qty,
        operationId: jo.work_order_operation_id ?? null,
        excludeJoId: id,
        submittedQty: Number(jo.job_order_qty) || 0,
      })
      componentLive = {
        inventory_item_id: comp.inventory_item_id,
        component_code: comp.component_code,
        component_name: comp.component_name,
        component_category: comp.component_category,
        uom: comp.uom,
        job_order_qty: qty.qty,
        ...(qcLive ? { qc_required: qcLive } : {}),
      }
    }
  }

  // Section 4: a Draft JO shows its linked Work Order operation's current values (Operation Code / Name,
  // Vendor Work Centre, Remarks). A released JO shows exactly what was saved at release.
  let operationLive: Record<string, unknown> | null = null
  if (joIsDraft && jo.work_order_id && jo.work_order_operation_id) {
    const op = (await getWoOperationInfo(service, jo.work_order_id, jo.work_order_operation_id)).info
    if (op) operationLive = inheritedOperationFields(op)
  }

  // Section 5: a Job Order saved before the vendor link existed is tied to its Vendor Master record by
  // the unique vendor code it already carries. Nothing is written here; the link is saved on the next save.
  let vendorLive: Record<string, unknown> | null = null
  if (joIsDraft && !jo.vendor_id && jo.vendor_code) {
    const { data: byCode } = await service
      .from('supplier_vendor_master')
      .select('id')
      .eq('code', jo.vendor_code)
      .eq('party_type', 'vendor')
      .maybeSingle()
    if (byCode?.id) vendorLive = { vendor_id: byCode.id }
  }

  const drawings = await getJoDrawings(service, id, jo)

  // Direct replacement JO: which rejected receipt line it is for, and (for a Draft) whether that need still stands
  // with the same quantity. Read-only; ordinary JOs have no replacement link and skip all of this.
  let replacement: Record<string, unknown> | null = null
  let replacementLiveQty: number | null = null
  if (jo.replacement_grn_line_item_id) {
    let need: ReplacementNeed | null = null
    if (joIsDraft && jo.work_order_id) {
      const needsResult = await getReplacementNeeds(service, jo.work_order_id)
      need = needsResult.needs.find(n => n.grn_line_item_id === jo.replacement_grn_line_item_id) ?? null
    }
    if (need) replacementLiveQty = need.non_reusable_qty
    const savedQty = Number(jo.job_order_qty) || 0
    replacement = {
      grn_line_item_id: jo.replacement_grn_line_item_id,
      grn_id: jo.replacement_grn_id ?? null,
      grn_number: jo.replacement_grn_number ?? null,
      source_jo_number: jo.replacement_jo_number ?? null,
      source_qty: jo.replacement_source_qty ?? null,
      need_missing: joIsDraft && !need,
      current_qty: need ? need.non_reusable_qty : null,
      qty_changed: Boolean(need) && Math.abs(need!.non_reusable_qty - savedQty) > 0.0005,
    }
  }

  // Later-operation JO: the saved accepted-return choice and (for a Draft) what is still available now. Read-only.
  const laterOp = await getSavedLaterOp(service, {
    id,
    work_order_id: jo.work_order_id ?? null,
    status: jo.status ?? null,
  }).catch(() => null)

  // History and notes are optional: empty until scripts 175 / 181 have been run
  const history = await getJoHistory(service, id)
  const notes = await getJoNotes(service, id)

  // Read-only eligibility for the mistaken-send Cancel JO action (same rule the PATCH enforces)
  const joIsCancelled = String(jo.status ?? '').trim().toLowerCase() === 'cancelled'
  const cancelBlock = !joIsDraft && !joIsCancelled ? await getCancelBlockMessage(service, jo) : null

  // Same read-only source-derived status the Job Orders list shows (nothing is saved or recorded here).
  let listStatus: string | null = null
  try {
    listStatus = (await deriveJoListStates(service, [jo], todayInIst())).get(id)?.list_status ?? null
  } catch {
    listStatus = basicJoListStates([jo]).get(id)?.list_status ?? null
  }

  return NextResponse.json({
    jobOrder: {
      ...enriched,
      list_status: listStatus,
      ...(componentLive ?? {}),
      ...(operationLive ?? {}),
      ...(vendorLive ?? {}),
      ...(replacementLiveQty !== null ? { job_order_qty: replacementLiveQty } : {}),
    },
    replacement,
    laterOp,
    materials: materials ?? [],
    attachments,
    drawings,
    history,
    notes,
    cancelBlock,
  })
}

// PATCH /api/job-orders/[id] — update a job order's header fields and (optionally) replace its materials
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  // Identity and recording fields are never writable through the form
  const {
    materials,
    drawings,
    id: _id, jo_number: _jo_number, created_by: _created_by, created_at: _created_at,
    updated_at: _updated_at, released_at: _released_at, released_by: _released_by,
    sent_at: _sent_at, sent_by: _sent_by, sent_date: _sent_date,
    cancel_reason: _cancel_reason, cancelled_at: _cancelled_at, cancelled_by: _cancelled_by,
    confirm_nothing_sent: _confirm_nothing_sent,
  vendor_address: _vendor_address,
  replacement_material_choices: _replacement_material_choices,
  replacement_grn_line_item_id: _replacement_grn_line_item_id,
  replacement_grn_id: _replacement_grn_id,
  replacement_grn_number: _replacement_grn_number,
  replacement_jo_id: _replacement_jo_id,
  replacement_jo_number: _replacement_jo_number,
  replacement_source_qty: _replacement_source_qty,
  later_op_selections: _later_op_selections,
  ...updates
  } = body
  const releaseSendFields = buildReleaseSendFields(user.id)
  const requestedOperationId: string | null | undefined = updates.work_order_operation_id
  const submittedOperationCode: string | null | undefined = updates.operation_code
  const service = getServiceClient()

  const { data: existing, error: existingErr } = await service
    .from('job_orders')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (existingErr) return NextResponse.json({ error: existingErr.message }, { status: 500 })
  if (!existing) return NextResponse.json({ error: 'Job order not found.' }, { status: 404 })

  const currentStatus = String(existing.status ?? 'Draft')
  const isDraft = currentStatus.trim().toLowerCase() === 'draft'
  const requestedStatus: string | undefined = updates.status
  const sameStatus = requestedStatus === undefined
    || requestedStatus.trim().toLowerCase() === currentStatus.trim().toLowerCase()

  // Cancel JO: a reason is always required; a sent JO also needs the user's confirmation that nothing
  // was physically sent and no dependent transaction exists.
  const isCancelRequest = requestedStatus === 'Cancelled' && currentStatus.trim().toLowerCase() !== 'cancelled'
  const cancelReason = String(body.cancel_reason ?? '').trim()
  if (isCancelRequest) {
    if (!cancelReason) return NextResponse.json({ error: 'A cancellation reason is required.' }, { status: 400 })
    if (cancelReason.length > 1000) return NextResponse.json({ error: 'The cancellation reason is too long (max 1000 characters).' }, { status: 400 })
    if (!isDraft) {
      if (body.confirm_nothing_sent !== true) {
        return NextResponse.json({ error: 'Confirm that nothing was physically sent and there are no dependent transactions before cancelling a sent Job Order.' }, { status: 400 })
      }
      const cancelBlock = await getCancelBlockMessage(service, existing)
      if (cancelBlock) return NextResponse.json({ error: cancelBlock }, { status: 409 })
    }
  }

  let historyAction = isDraft ? 'Draft Saved' : 'Updated'
  let historyDetails: string | null = null
  let sendNow = false

  // Section 3 drawing rows; null when the caller did not send a drawings array
  const submittedDrawingRows = cleanDrawingRows(drawings)

  if (isDraft) {
    if (requestedStatus === 'Released') {
      // Judge the rows being submitted; if none were sent, judge what is already saved.
      const rowsToCheck = submittedDrawingRows
        ?? cleanDrawingRows(await getJoDrawings(service, id, existing))
        ?? []
      if (!hasCompleteDrawingRow(rowsToCheck)) {
        return NextResponse.json({ error: DRAWING_REQUIRED_MESSAGE }, { status: 400 })
      }
    }

    if (requestedStatus === 'On Hold' || requestedStatus === 'Cancelled') {
      // Hold / Cancel actions never touch Section 1 values
      delete updates.jo_date
      delete updates.priority
      historyAction = requestedStatus
    } else if (requestedStatus !== undefined && !sameStatus && requestedStatus !== 'Released') {
      return NextResponse.json({ error: 'Status cannot be set manually.' }, { status: 400 })
    } else {
      if (updates.priority !== undefined && !JO_PRIORITIES.includes(updates.priority)) {
        return NextResponse.json({ error: 'Invalid Priority.' }, { status: 400 })
      }
      if (updates.jo_date !== undefined) {
        const workOrderId = updates.work_order_id !== undefined ? updates.work_order_id : existing.work_order_id
        const releaseInfo = await getWoReleaseDate(service, workOrderId)
        if (releaseInfo.error) return NextResponse.json({ error: releaseInfo.error }, { status: 500 })
        const dateError = validateJoDate(updates.jo_date, releaseInfo.date)
        if (dateError) return NextResponse.json({ error: dateError }, { status: 400 })
        historyDetails = `JO Date ${updates.jo_date}`
      }
      // Section 10: judge the value that will actually be saved (submitted, else the saved one) against the
      // JO Date that will actually be saved, so Release & Send checks the saved record and not only the calendar.
      if (updates.expected_return_date !== undefined) {
        updates.expected_return_date = String(updates.expected_return_date ?? '').trim() || null
      }
      const effectiveReturnDate = updates.expected_return_date !== undefined
        ? updates.expected_return_date
        : existing.expected_return_date
      const effectiveJoDate = updates.jo_date !== undefined ? updates.jo_date : existing.jo_date
      const returnDateError = validateExpectedReturnDate(effectiveReturnDate, effectiveJoDate, requestedStatus === 'Released')
      if (returnDateError) return NextResponse.json({ error: returnDateError }, { status: 400 })
      if (requestedStatus === 'Released') {
        // The entries are saved as a Draft first; the release itself (status, Sent Date, stock and vendor
        // tracking postings) is one atomic database step run after the rows are saved.
        sendNow = true
        updates.status = 'Draft'
        historyAction = 'Released'
      } else {
        updates.status = 'Draft'
      }
    }
  } else {
    // After Release: Section 1 values are frozen and status can only move through approved actions
    delete updates.jo_date
    delete updates.priority
    if (sameStatus) {
      delete updates.status
    } else if (requestedStatus === 'On Hold' || requestedStatus === 'Cancelled') {
      historyAction = requestedStatus
    } else if (requestedStatus === 'Draft') {
      return NextResponse.json({ error: 'A released Job Order cannot be saved back to Draft.' }, { status: 409 })
    } else if (requestedStatus === 'Released') {
      return NextResponse.json({ error: `This Job Order is already ${currentStatus}; Release & Send is only available for a Draft.` }, { status: 409 })
    } else {
      return NextResponse.json({ error: 'Status cannot be set manually.' }, { status: 400 })
    }
  }

  if (isCancelRequest) {
    Object.assign(updates, { cancel_reason: cancelReason, cancelled_at: new Date().toISOString(), cancelled_by: user.id })
    historyDetails = isDraft
      ? 'Cancelled before sending'
      : 'Cancelled a sent Job Order. Confirmed nothing was physically sent and no dependent transactions exist'
  }

  // Section 9: the old single remarks field is no longer written; notes live in job_order_notes
  delete updates.remarks

  // Section 10: Material Issue Date is no longer part of the form (the Stores Issue Date in Section 6 is
  // the source), so it is never written from here. Expected Return Date is fixed once the JO is sent
  // and by Hold / Cancel actions.
  delete updates.material_issue_date
  if (!isDraft || requestedStatus === 'On Hold' || requestedStatus === 'Cancelled') {
    delete updates.expected_return_date
  }

  // Section 2 values belong to the parent Work Order: never accepted from the client.
  delete updates.order_id
  delete updates.customer_order_no
  delete updates.bom_line_no
  delete updates.source_type
  delete updates.work_order_operation_id

  // Section 4: Operation Code / Name, Vendor Work Centre, Operation Description and the routing
  // reference belong to the Work Order's operation: never accepted from the client.
  // Operation To Be Done is no longer part of the form and is left untouched.
  delete updates.operation_code
  delete updates.operation_name
  delete updates.vendor_work_centre
  delete updates.operation_description
  delete updates.operation_to_be_done
  delete updates.routing_id
  delete updates.routing_code
  delete updates.routing_revision

  // Section 3: Completed / Balance Qty are execution values, never written from this form.
  delete updates.completed_qty
  delete updates.balance_qty

  // Sections 11 / 12: Transport Required and Inspection on Return are retired fields, and QC Required is
  // always taken from the component's Item Master, so none of the three is ever accepted from the client.
  delete updates.transport_required
  delete updates.inspection_on_return
  delete updates.qc_required
  // Rate Reference, Transport Terms and Payment Terms are fixed once the JO is sent and by Hold / Cancel.
  if (!isDraft || requestedStatus === 'On Hold' || requestedStatus === 'Cancelled') {
    delete updates.rate_reference_po_no
    delete updates.transport_terms
    delete updates.payment_terms
  } else if (updates.transport_terms !== undefined) {
    const transportTermsError = validateTransportTerms(updates.transport_terms, existing.transport_terms)
    if (transportTermsError) return NextResponse.json({ error: transportTermsError }, { status: 400 })
  }

  // Component, UOM, JO Qty and drawing references are fixed once the JO leaves Draft, and are
  // never touched by a Hold / Cancel action.
  const instructionFrozen = !isDraft || requestedStatus === 'On Hold' || requestedStatus === 'Cancelled'
  if (instructionFrozen) {
    // Section 8: Special Instructions are fixed after Release and by Hold / Cancel
    delete updates.special_instructions
    delete updates.inventory_item_id
    delete updates.component_code
    delete updates.component_name
    delete updates.component_category
    delete updates.uom
    delete updates.job_order_qty
    delete updates.drawing_no
    delete updates.revision_no
  } else if (submittedDrawingRows !== null) {
    if (!(await drawingsTableReady(service))) {
      return NextResponse.json({ error: JO_SETUP_HINT }, { status: 500 })
    }
    Object.assign(updates, legacyDrawingPair(submittedDrawingRows))
  }

  // Section 6: set for a Draft save that is linked to a Work Order (normal first JO => Stores issue rows)
  let inheritedMaterialSource: JoMaterialSource | null = null

  // Direct replacement JO (Draft only): quantity and material come from its QC need and its new Stores issue
  let replacementCtx: { need: ReplacementNeed | null } | null = null
  let replacementSource: ReplacementMaterialSource | null = null
  if (isDraft && existing.replacement_grn_line_item_id && existing.work_order_id) {
    const needsResult = await getReplacementNeeds(service, existing.work_order_id)
    if (needsResult.error) return NextResponse.json({ error: needsResult.error }, { status: 500 })
    replacementCtx = {
      need: needsResult.needs.find(n => n.grn_line_item_id === existing.replacement_grn_line_item_id) ?? null,
    }
    if (updates.work_order_id !== undefined && (updates.work_order_id || null) !== (existing.work_order_id ?? null)) {
      return NextResponse.json({ error: 'The Work Order of a replacement Job Order cannot be changed.' }, { status: 400 })
    }
  }

  // Later-operation JO (Draft only): quantity, operation and part rows follow its chosen accepted returns.
  let laterCtx: { savedSelections: { grn_line_item_id: string; qty: number }[] } | null = null
  let laterResolved: LaterOpResolved | null = null
  if (isDraft && existing.work_order_id) {
    const { data: savedSources, error: savedSourcesErr } = await service
      .from('job_order_return_sources')
      .select('source_grn_line_item_id, qty')
      .eq('job_order_id', id)
    if (!savedSourcesErr && (savedSources ?? []).length > 0) {
      laterCtx = {
        savedSelections: (savedSources ?? []).map((r: any) => ({ grn_line_item_id: r.source_grn_line_item_id, qty: Number(r.qty) })),
      }
      if (updates.work_order_id !== undefined && (updates.work_order_id || null) !== (existing.work_order_id ?? null)) {
        return NextResponse.json({ error: 'The Work Order of a later-operation Job Order cannot be changed.' }, { status: 400 })
      }
    }
  }

  if (!isDraft) {
    // A released JO's saved parent connection and inherited values are frozen
    delete updates.work_order_id
    delete updates.work_order_operation_id
    delete updates.operation_code
    delete updates.operation_name
  } else if (requestedStatus !== 'On Hold' && requestedStatus !== 'Cancelled') {
    const targetWoId = updates.work_order_id !== undefined ? (updates.work_order_id || null) : existing.work_order_id
    const woChanged = updates.work_order_id !== undefined && (updates.work_order_id || null) !== (existing.work_order_id ?? null)
    // Section 4: what the release check should judge (inherited value if refreshed, else what is saved)
    let releaseVendorWc: string | null | undefined = undefined
    let releaseOperationCode: string | null = existing.operation_code ?? null
    let releaseHasOperation = Boolean(existing.work_order_operation_id)
    const routingColumnsReady = await routingRefColumnsReady(service)
    if (targetWoId) {
      const linked = await getWoLinkedInfo(service, targetWoId)
      if (linked.error) return NextResponse.json({ error: linked.error }, { status: 400 })
      Object.assign(updates, linked.info)
      if (!replacementCtx && !laterCtx && (requestedOperationId !== undefined || woChanged)) {
        const operationLink = await resolveWoOperationId(
          service, targetWoId, woChanged ? null : requestedOperationId,
          submittedOperationCode ?? existing.operation_code,
        )
        if (operationLink.error) return NextResponse.json({ error: operationLink.error }, { status: 400 })
        updates.work_order_operation_id = operationLink.id
      }

      // Section 3: component, category and UOM always come from the parent Work Order; JO Qty
      // follows the normal first-JO rule (later operations keep the submitted quantity).
      const woComponent = await getWoComponentInfo(service, targetWoId)
      if (woComponent.error || !woComponent.info) {
        return NextResponse.json({ error: woComponent.error ?? 'Linked Work Order not found.' }, { status: 400 })
      }
      const comp = woComponent.info
      Object.assign(updates, {
        inventory_item_id: comp.inventory_item_id,
        component_code: comp.component_code,
        component_name: comp.component_name,
        component_category: comp.component_category,
        uom: comp.uom,
      })
      const qcFromItem = await getItemQcRequired(service, comp.inventory_item_id)
      if (qcFromItem) updates.qc_required = qcFromItem
      const effectiveOperationId: string | null = updates.work_order_operation_id !== undefined
        ? updates.work_order_operation_id
        : (existing.work_order_operation_id ?? null)
      const submittedQty = updates.job_order_qty !== undefined ? (Number(updates.job_order_qty) || 0) : null
      if (replacementCtx) {
        // Quantity follows the current non-reusable QC quantity; never the client's value
        delete updates.job_order_qty
        if (replacementCtx.need) {
          updates.job_order_qty = replacementCtx.need.non_reusable_qty
          updates.replacement_source_qty = replacementCtx.need.non_reusable_qty
        }
      } else if (laterCtx) {
        // JO Qty is the total Qty to Send chosen in Section 2, re-validated against what is available now.
        const selections = Array.isArray(body.later_op_selections) ? body.later_op_selections : laterCtx.savedSelections
        const check = await resolveLaterOpSelection(service, {
          workOrderId: targetWoId,
          selections,
          excludeJoId: id,
          componentCode: comp.component_code,
        })
        if (!check.ok) {
          return NextResponse.json({ error: `${check.error} Nothing was sent.` }, { status: check.status })
        }
        if (check.resolved.nextOperationId !== existing.work_order_operation_id) {
          return NextResponse.json({ error: 'The selected returns do not feed this Job Order\'s operation. Nothing was sent.' }, { status: 409 })
        }
        laterResolved = check.resolved
        updates.job_order_qty = check.resolved.totalQty
      } else {
        const resolvedQty = await resolveJoQty(service, {
          workOrderId: targetWoId,
          workOrderQty: comp.work_order_qty,
          operationId: effectiveOperationId,
          excludeJoId: id,
          submittedQty: submittedQty ?? 0,
        })
        if (resolvedQty.source === 'work_order') updates.job_order_qty = resolvedQty.qty
      }

      if (replacementCtx) {
        let chosenLineIds: string[] = Array.isArray(body.replacement_material_choices)
          ? body.replacement_material_choices.map(String)
          : []
        if (chosenLineIds.length === 0) {
          const { data: savedRows } = await service
            .from('job_order_materials')
            .select('stores_issue_line_id')
            .eq('job_order_id', id)
          chosenLineIds = (savedRows ?? []).map((r: any) => r.stores_issue_line_id).filter(Boolean)
        }
        replacementSource = await getReplacementMaterialSource(service, {
          workOrderId: targetWoId,
          grnLineItemId: existing.replacement_grn_line_item_id,
          excludeJoId: id,
          chosenLineIds,
        })
        inheritedMaterialSource = replacementSource
      } else if (laterCtx) {
        inheritedMaterialSource = null
      } else {
        inheritedMaterialSource = await getJoMaterialSource(service, {
          workOrderId: targetWoId,
          operationId: effectiveOperationId,
          excludeJoId: id,
        })
      }

      // Section 4: inherit the selected operation's values from the Work Order's own operation row
      releaseHasOperation = Boolean(effectiveOperationId)
      const operationSource = await getWoOperationInfo(service, targetWoId, effectiveOperationId)
      if (operationSource.error) return NextResponse.json({ error: operationSource.error }, { status: 400 })
      if (operationSource.info) {
        Object.assign(updates, inheritedOperationFields(operationSource.info))
        releaseVendorWc = operationSource.info.vendor_work_centre
        releaseOperationCode = operationSource.info.operation_code
      } else if (
        !effectiveOperationId
        && (requestedOperationId !== undefined || woChanged)
        && (woChanged || !String(submittedOperationCode ?? '').trim())
      ) {
        // Operation deselected (or Work Order changed): drop the old operation's inherited values
        Object.assign(updates, clearedOperationFields())
        releaseVendorWc = null
        releaseOperationCode = null
      }
      if (routingColumnsReady) {
        const routingRef = await getWoRoutingRef(service, targetWoId)
        if (routingRef) Object.assign(updates, routingRef)
        else if (woChanged) Object.assign(updates, { routing_id: null, routing_code: null, routing_revision: null })
      }
    } else if (updates.work_order_id !== undefined) {
      Object.assign(updates, {
        order_id: null, customer_order_no: null, bom_line_no: null, source_type: null,
        work_order_operation_id: null,
        ...clearedOperationFields(),
        ...(routingColumnsReady ? { routing_id: null, routing_code: null, routing_revision: null } : {}),
      })
      releaseVendorWc = null
      releaseOperationCode = null
      releaseHasOperation = false
    }

    if (requestedStatus === 'Released') {
      const vendorWc = releaseVendorWc !== undefined ? releaseVendorWc : existing.vendor_work_centre
      if (!String(vendorWc ?? '').trim()) {
        return NextResponse.json(
          { error: vendorWorkCentreBlockMessage(releaseOperationCode, releaseHasOperation) },
          { status: 400 },
        )
      }
      if (targetWoId && !releaseHasOperation) {
        return NextResponse.json(
          { error: 'Release blocked: this Job Order is not linked to a fixed operation of its Work Order, so the return GRN could not resolve the process. Select an operation from the Work Order and save the Draft. Nothing was sent.' },
          { status: 400 },
        )
      }
      const materialBlock = replacementCtx
        ? (replacementCtx.need
            ? replacementReleaseBlockMessage(replacementSource)
            : 'Release blocked: the replacement need no longer exists (the QC result was corrected or it was already used).')
        : materialReleaseBlockMessage(inheritedMaterialSource)
      if (materialBlock) return NextResponse.json({ error: materialBlock }, { status: 400 })

      // A QC correction changed the quantity since this Draft was last saved: refresh it, but do not send until reviewed
      if (replacementCtx?.need) {
        const savedQty = Number(existing.job_order_qty) || 0
        if (Math.abs(savedQty - replacementCtx.need.non_reusable_qty) > 0.0005) {
          await service
            .from('job_orders')
            .update({
              job_order_qty: replacementCtx.need.non_reusable_qty,
              replacement_source_qty: replacementCtx.need.non_reusable_qty,
            })
            .eq('id', id)
          return NextResponse.json({
            error: `The replacement quantity changed from ${savedQty} to ${replacementCtx.need.non_reusable_qty} after a QC correction. The Draft has been refreshed - review it and press Release & Send again. Nothing was sent.`,
          }, { status: 409 })
        }
      }
    }
  }

  // Section 5: Vendor Code / Name come from the selected Vendor Master record; contacts are the values saved
  // on this Job Order. All vendor values are fixed once the JO leaves Draft and by Hold / Cancel.
  if (instructionFrozen) {
    for (const f of VENDOR_FIELDS) delete updates[f]
  } else if (updates.vendor_id !== undefined) {
    if (!(await vendorColumnReady(service))) {
      return NextResponse.json({ error: JO_SETUP_HINT }, { status: 500 })
    }
    const vendorResolved = await resolveVendorFields(service, {
      vendorId: updates.vendor_id || null,
      existingVendorId: existing.vendor_id ?? null,
      contacts: { contact_person: updates.contact_person, phone: updates.phone, email: updates.email },
    })
    if (vendorResolved.error) return NextResponse.json({ error: vendorResolved.error }, { status: 400 })
    Object.assign(updates, vendorResolved.fields)
    if (requestedStatus === 'Released' && !updates.vendor_id) {
      return NextResponse.json({ error: VENDOR_REQUIRED_MESSAGE }, { status: 400 })
    }
  } else {
    // No vendor selection sent: the saved vendor stays as it is (only contacts may change)
    delete updates.vendor_code
    delete updates.vendor_name
    if (requestedStatus === 'Released' && !existing.vendor_id) {
      return NextResponse.json({ error: VENDOR_REQUIRED_MESSAGE }, { status: 400 })
    }
  }

  // What this save changes, kept in the history entry (compared before anything is written)
  let historyChanges: JoHistoryChange[] = []
  if (historyAction === 'Draft Saved' || historyAction === 'Released' || historyAction === 'Updated') {
    historyChanges = diffJoChanges(existing, updates)
    if (!instructionFrozen && submittedDrawingRows !== null) {
      try {
        const fmt = (rows: any[]) => rows
          .map(d => `${d.drawing_no} rev ${d.revision_no}`)
          .join(', ')
        const previousRows = cleanDrawingRows(await getJoDrawings(service, id, existing)) ?? []
        const previous = fmt(previousRows)
        const next = fmt(submittedDrawingRows)
        if (previous !== next) historyChanges.push({ field: 'Drawings', previous, new: next })
      } catch {
        // History detail only; the save itself is unaffected
      }
    }
  }
  const sendingEventId = isCancelRequest && !isDraft ? await findSendingEventId(service, id) : null

  // Cancelling a mistaken send reverses only this JO's postings, once, in the same transaction as the cancellation.
  if (isCancelRequest && !isDraft) {
    const cancelled = await cancelSentJobOrderAtomically(service, { joId: id, userId: user.id, reason: cancelReason })
    if (!cancelled.ok) return NextResponse.json({ error: cancelled.error }, { status: cancelled.status })
  }

  const { data: jo, error: joErr } = await service
    .from('job_orders')
    .update(updates)
    .eq('id', id)
    .select('id, jo_number, status, sent_date, work_order_id, work_order_operation_id, inventory_item_id, operation_code')
    .single()

  if (joErr || !jo) {
    const message = needsJoSetup(joErr?.message) ? JO_SETUP_HINT : (joErr?.message ?? 'Failed to update job order.')
    return NextResponse.json({ error: message }, { status: 500 })
  }

  if (!sendNow) {
    await recordJoEvent(service, {
      joId: id,
      userId: user.id,
      action: historyAction,
      details: historyDetails,
      reason: isCancelRequest ? cancelReason : null,
      changes: historyChanges,
      relatedEventId: sendingEventId,
    })
  }
  if (isCancelRequest && !isDraft && (jo.work_order_id ?? existing.work_order_id)) {
    await recordWoEvent(service, {
      woId: jo.work_order_id ?? existing.work_order_id,
      userId: user.id,
      action: 'Job Order Send Cancelled',
      reason: cancelReason,
      details: `${jo.jo_number ?? 'Job Order'}${jo.operation_code ? ` (${jo.operation_code})` : ''} send cancelled; not an actual dispatch`,
    }).catch(() => null)
  }

  // Replace drawing rows only for a Draft save and only when the caller sent a drawings array
  if (!instructionFrozen && submittedDrawingRows !== null) {
    const drawingErr = await saveJoDrawings(service, {
      id,
      work_order_id: jo.work_order_id ?? null,
      inventory_item_id: jo.inventory_item_id ?? null,
      work_order_operation_id: jo.work_order_operation_id ?? null,
      operation_code: jo.operation_code ?? null,
    }, submittedDrawingRows)
    if (drawingErr) {
      return NextResponse.json({ error: `Job Order saved, but its drawing rows could not be saved: ${drawingErr}` }, { status: 500 })
    }
  }

  // Section 6: a Draft normal first JO takes its rows from the confirmed Stores issue (never from the request).
  // Rows that came from a Stores issue are never replaced after release, Hold or Cancel.
  const inheritedWritePath = !instructionFrozen && inheritedMaterialSource?.normal_first_jo === true
  if (!instructionFrozen && laterResolved) {
    // Later-operation JO: read-only processed-part rows follow the chosen returns; no Stores issue, no heat assignment.
    const laterErr = await saveLaterOpSelection(service, {
      joId: id,
      inventoryItemId: jo.inventory_item_id ?? null,
      resolved: laterResolved,
    })
    if (laterErr) return NextResponse.json({ error: laterErr }, { status: 500 })
  } else if (inheritedWritePath && inheritedMaterialSource) {
    if (!inheritedMaterialSource.error) {
      await service.from('job_order_materials').delete().eq('job_order_id', id)
      if (inheritedMaterialSource.rows.length > 0) {
        const { error: matErr } = await service
          .from('job_order_materials')
          .insert(inheritedMaterialSource.rows.map(r => sourceRowToMaterialInsert(id, r)))
        if (matErr) {
          return NextResponse.json({ error: `Job Order saved, but its material rows could not be saved: ${matErr.message}` }, { status: 500 })
        }
      }
    }
  } else if (Array.isArray(materials) && !(instructionFrozen && await hasInheritedMaterialRows(service, id))) {
    // Replace materials only when the caller explicitly sent a materials array
    await service.from('job_order_materials').delete().eq('job_order_id', id)
    if (materials.length > 0) {
      const matRows = materials.map((m: any) => ({
        job_order_id:      id,
        inventory_item_id: m.inventory_item_id || null,
        material_code:     m.material_code     || null,
        description:       m.description       || null,
        heat_batch_no:     m.heat_batch_no     || null,
        qty:               Number(m.qty)       || 0,
        uom:               m.uom               || null,
        issue_date:        m.issue_date        || null,
        condition:         m.condition         || 'Good',
      }))
      await service.from('job_order_materials').insert(matRows)
    }
  }

  if (sendNow) {
    const sent = await sendJobOrderAtomically(service, {
      joId: id,
      userId: user.id,
      replacement: Boolean(existing.replacement_grn_line_item_id),
      laterOp: Boolean(laterCtx),
    })
    if (!sent.ok) {
      return NextResponse.json(
        { error: `${sent.error} Your entries were saved as a Draft; the Job Order was not released.` },
        { status: sent.status },
      )
    }
    if (!sent.alreadySent) {
      try { await snapshotVendorAddress(service, id) } catch { /* address snapshot is best-effort */ }
      const sentDate = sent.sentDate ?? releaseSendFields.sent_date
      await recordJoEvent(service, {
        joId: id,
        userId: user.id,
        action: 'Released',
        details: `${historyDetails ? `${historyDetails}. ` : ''}Released and sent. Sent Date ${sentDate}`,
        changes: historyChanges,
      })
      await recordWoJoSent(service, {
        woId: jo.work_order_id ?? null,
        userId: user.id,
        joNumber: jo.jo_number,
        operationCode: jo.operation_code ?? null,
        sentDate,
      })
    }
    return NextResponse.json({ jobOrder: { ...jo, status: 'Released', sent_date: sent.sentDate ?? jo.sent_date } })
  }

  return NextResponse.json({ jobOrder: jo })
}
