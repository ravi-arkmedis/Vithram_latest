import { createClient } from '@/lib/supabase/server'
import {
  getReplacementNeeds,
  getFirstWoOperationId,
  getReplacementMaterialSource,
  replacementReleaseBlockMessage,
  replacementHeaderFields,

  type ReplacementNeed,
} from '@/lib/job-order-replacement'
import {
  resolveLaterOpSelection,
  saveLaterOpSelection,
  type LaterOpResolved,
} from '@/lib/job-order-later-op'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { todayInIst } from '@/lib/work-order-header'
import { JO_PRIORITIES, validateExpectedReturnDate, validateJoDate } from '@/lib/job-order-date'
import { basicJoListStates, deriveJoListStates, selectIn, type JoListState } from '@/lib/job-order-list-status'
import { isReworkSetupError } from '@/lib/job-order-rework'
import {
  DRAWING_REQUIRED_MESSAGE,
  JO_SETUP_HINT,
  buildReleaseSendFields,
  sendJobOrderAtomically,
  recordWoJoSent,
  cleanDrawingRows,
  drawingsTableReady,
  getWoComponentInfo,
  getItemQcRequired,
  validateTransportTerms,
  getWoLinkedInfo,
  getWoOperationInfo,
  getWoReleaseDate,
  getWoRoutingRef,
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
  VENDOR_REQUIRED_MESSAGE,
  getJoMaterialSource,
  materialReleaseBlockMessage,
  resolveVendorFields,
  sourceRowToMaterialInsert,
  vendorColumnReady,
} from '@/lib/job-order-server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/job-orders — list all job orders with joined names
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const { data, error } = await service
    .from('job_orders')
    .select(`
      *,
      work_orders ( wo_number ),
      orders ( order_number, customer_name ),
      inventory_items (
        item_code, item_name,
        inventory_uoms ( abbreviation )
      )
    `)
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const joIds = (data ?? []).map((jo: any) => jo.id)

  const { data: attachmentsRaw } = joIds.length
    ? await service
        .from('job_order_attachments')
        .select('*')
        .in('job_order_id', joIds)
        .order('created_at', { ascending: true })
    : { data: [] as any[] }

  const attachmentsByJo: Record<string, any[]> = {}
  await Promise.all(
    (attachmentsRaw ?? []).map(async (a: any) => {
      const { data: signedData } = await service.storage
        .from('files')
        .createSignedUrl(a.file_path, 3600)
      const withUrl = { ...a, signedUrl: signedData?.signedUrl ?? null }
      if (!attachmentsByJo[a.job_order_id]) attachmentsByJo[a.job_order_id] = []
      attachmentsByJo[a.job_order_id].push(withUrl)
    }),
  )

  // Derived list status (Draft / In Progress / Completed / Cancelled) and Overdue flag, read-only.
  let listStates: Map<string, JoListState>
  let statusWarning: string | null = null
  try {
    listStates = await deriveJoListStates(service, data ?? [], todayInIst())
  } catch (e: any) {
    listStates = basicJoListStates(data ?? [])
    statusWarning = `Completed and Overdue could not be calculated from the return records (${e?.message ?? 'unknown error'}). In Progress is shown for every sent Job Order.`
  }

  // The exact saved Work Order operation of each JO (read-only). A JO without a valid link to an operation of
  // its own Work Order shows no operation: nothing is inferred from the JO Number or the copied text columns.
  const opById = new Map<string, any>()
  try {
    const opIds = Array.from(new Set((data ?? []).map((jo: any) => jo.work_order_operation_id).filter(Boolean))) as string[]
    const ops = await selectIn(
      service, 'work_order_routing_operations', 'id, work_order_id, seq_no, operation_code, operation_name', 'id', opIds,
    )
    for (const o of ops) opById.set(o.id, o)
  } catch (e: any) {
    statusWarning = `${statusWarning ? `${statusWarning} ` : ''}Operations could not be read from the Work Orders (${e?.message ?? 'unknown error'}).`
  }

  // Saved internal notes per JO (read-only count). Paged so more than 1000 notes are never silently cut off.
  const noteCountByJo = new Map<string, number>()
  let notesReadable = true
  try {
    for (let i = 0; i < joIds.length; i += 100) {
      const chunk = joIds.slice(i, i + 100)
      for (let from = 0; ; from += 1000) {
        const { data: noteRows, error: noteErr } = await service
          .from('job_order_notes')
          .select('jo_id')
          .in('jo_id', chunk)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, from + 999)
        if (noteErr) throw new Error(noteErr.message)
        for (const r of noteRows ?? []) noteCountByJo.set(r.jo_id, (noteCountByJo.get(r.jo_id) ?? 0) + 1)
        if ((noteRows?.length ?? 0) < 1000) break
      }
    }
  } catch (e: any) {
    notesReadable = false
    statusWarning = `${statusWarning ? `${statusWarning} ` : ''}Note counts could not be read (${e?.message ?? 'unknown error'}).`
  }

  // Recorded RW sendings per original JO (read-only): references for search and the Rework (N) indicator.
  // N counts sendings only, never pieces, return GRNs or amendments. Before script 188 is run there are none.
  const reworkRefsByJo = new Map<string, string[]>()
  let reworkReadable = true
  try {
    for (let i = 0; i < joIds.length; i += 100) {
      const chunk = joIds.slice(i, i + 100)
      for (let from = 0; ; from += 1000) {
        const { data: rwRows, error: rwErr } = await service
          .from('job_order_rework_sendings')
          .select('id, job_order_id, rework_reference')
          .in('job_order_id', chunk)
          .order('id', { ascending: true })
          .range(from, from + 999)
        if (rwErr) throw rwErr
        for (const r of rwRows ?? []) {
          const arr = reworkRefsByJo.get(r.job_order_id) ?? []
          arr.push(String(r.rework_reference ?? ''))
          reworkRefsByJo.set(r.job_order_id, arr)
        }
        if ((rwRows?.length ?? 0) < 1000) break
      }
    }
  } catch (e: any) {
    if (!isReworkSetupError(e)) {
      reworkReadable = false
      statusWarning = `${statusWarning ? `${statusWarning} ` : ''}Rework references could not be read (${e?.message ?? 'unknown error'}).`
    }
  }

  const enriched = (data ?? []).map((jo: any) => {
    const op = jo.work_order_operation_id ? opById.get(jo.work_order_operation_id) : null
    const linkedOp = op && op.work_order_id === jo.work_order_id ? op : null
    return {
    ...jo,
    op_seq_no:      linkedOp && Number.isFinite(Number(linkedOp.seq_no)) ? Number(linkedOp.seq_no) : null,
    op_code:        linkedOp?.operation_code ?? null,
    op_name:        linkedOp?.operation_name ?? null,
    pending_return_qty: listStates.get(jo.id)?.pending_return_qty ?? null,
    rework_pending_qty: listStates.get(jo.id)?.rework_pending_qty ?? null,
    rework_refs:    reworkReadable ? (reworkRefsByJo.get(jo.id) ?? []) : [],
    rework_count:   reworkReadable ? (reworkRefsByJo.get(jo.id)?.length ?? 0) : 0,
    list_status:    listStates.get(jo.id)?.list_status ?? 'Draft',
    is_overdue:     listStates.get(jo.id)?.is_overdue ?? false,
    wo_number:      jo.work_orders?.wo_number      ?? jo.work_order_id ?? null,
    // Only a saved link that resolves to an existing Work Order can be opened; nothing is guessed from wo_number.
    wo_link_id:     jo.work_order_id && jo.work_orders ? jo.work_order_id : null,
    notes_count:    notesReadable ? (noteCountByJo.get(jo.id) ?? 0) : null,
    order_number:   jo.orders?.order_number         ?? jo.order_id      ?? null,
    customer_name_from_order: jo.orders?.customer_name ?? null,
    component_code: jo.inventory_items?.item_code   ?? jo.component_code,
    component_name: jo.inventory_items?.item_name   ?? jo.component_name,
    uom:            jo.inventory_items?.inventory_uoms?.abbreviation ?? jo.uom,
    attachments:    attachmentsByJo[jo.id] ?? [],
    }
  })

  return NextResponse.json({ jobOrders: enriched, statusWarning })
}

// POST /api/job-orders — create a new job order
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const service = getServiceClient()

  const {
    jo_date, status, priority,
    work_order_id, work_order_operation_id,
    inventory_item_id, component_code, component_name, component_category,
    uom, drawing_no, revision_no, job_order_qty, completed_qty,
    operation_code, operation_name, vendor_work_centre,
    operation_to_be_done, operation_description,
    vendor_id, contact_person, phone, email,
    special_instructions,
    expected_return_date,
    rate_reference_po_no, transport_terms,
    payment_terms,
    remarks,
    materials, // array of material rows
    drawings,  // array of { drawing_no, revision_no } rows
    replacement_grn_line_item_id, // optional: the rejected receipt line this JO replaces
    replacement_material_choices, // optional: chosen Stores issue line ids when several are eligible
    later_op_selections, // optional: [{ grn_line_item_id, qty }] accepted returns of the immediately previous JO
  } = body

  // A new JO is either saved as Draft or released; no other status can be set here.
  const requestedStatus = status || 'Draft'
  if (requestedStatus !== 'Draft' && requestedStatus !== 'Released') {
    return NextResponse.json({ error: 'A new Job Order can only be saved as Draft or Released.' }, { status: 400 })
  }
  const isRelease = requestedStatus === 'Released'

  const requestedPriority = priority || 'Medium'
  if (!JO_PRIORITIES.includes(requestedPriority)) {
    return NextResponse.json({ error: 'Invalid Priority.' }, { status: 400 })
  }

  // JO Date: never in the future, never before the linked Work Order's actual Release date.
  const joDateValue = jo_date || todayInIst()
  const releaseInfo = await getWoReleaseDate(service, work_order_id)
  if (releaseInfo.error) return NextResponse.json({ error: releaseInfo.error }, { status: 500 })
  const dateError = validateJoDate(joDateValue, releaseInfo.date)
  if (dateError) return NextResponse.json({ error: dateError }, { status: 400 })

  const transportTermsError = validateTransportTerms(transport_terms)
  if (transportTermsError) return NextResponse.json({ error: transportTermsError }, { status: 400 })

  // Section 10: Expected Return Date is optional for a Draft, required for Release & Send, never before JO Date.
  const returnDateError = validateExpectedReturnDate(expected_return_date, joDateValue, isRelease)
  if (returnDateError) return NextResponse.json({ error: returnDateError }, { status: 400 })

  // Drawing references (Section 3). A request that sends no drawings array but still carries the old
  // single Drawing No / Revision No pair is treated as one row.
  const drawingRows = cleanDrawingRows(drawings)
    ?? cleanDrawingRows([{ drawing_no, revision_no }])
    ?? []
  if (isRelease && !hasCompleteDrawingRow(drawingRows)) {
    return NextResponse.json({ error: DRAWING_REQUIRED_MESSAGE }, { status: 400 })
  }
  if (drawingRows.length > 0 && !(await drawingsTableReady(service))) {
    return NextResponse.json({ error: JO_SETUP_HINT }, { status: 500 })
  }

  // Direct replacement JO: the selected QC need must still be outstanding for this Work Order. A need that already
  // has an unsent JO is never duplicated; the caller is told which JO to reopen.
  let replacementCtx: { need: ReplacementNeed; firstOpId: string } | null = null
  if (replacement_grn_line_item_id) {
    if (!work_order_id) {
      return NextResponse.json({ error: 'Select the Linked Work Order before choosing a replacement need.' }, { status: 400 })
    }
    const needsResult = await getReplacementNeeds(service, work_order_id)
    if (needsResult.error) return NextResponse.json({ error: needsResult.error }, { status: needsResult.setupMissing ? 500 : 400 })
    const need = needsResult.needs.find(n => n.grn_line_item_id === replacement_grn_line_item_id)
    if (!need) {
      return NextResponse.json({ error: 'This replacement need is no longer available (it was already used, or the QC result changed). Reload and choose again.' }, { status: 409 })
    }
    if (need.existing_jo_id) {
      return NextResponse.json({
        error: `A replacement Job Order (${need.existing_jo_number ?? 'Draft'}) already exists for this rejection. Reopen it instead.`,
        existing_jo_id: need.existing_jo_id,
      }, { status: 409 })
    }
    const firstOpId = await getFirstWoOperationId(service, work_order_id)
    if (!firstOpId) {
      return NextResponse.json({ error: 'The Work Order has no saved routing operation, so a replacement Job Order cannot be created.' }, { status: 400 })
    }
    replacementCtx = { need, firstOpId }
  }

  // Later-operation JO: built from accepted partial returns of ONE immediately previous JO. The operation is the
  // immediately next saved WO operation of that source, never chosen by Production. A Draft reserves nothing.
  let laterResolved: LaterOpResolved | null = null
  const laterSelections = Array.isArray(later_op_selections) ? later_op_selections : []
  if (laterSelections.length > 0) {
    if (replacementCtx) {
      return NextResponse.json({ error: 'A replacement Job Order cannot also use accepted returns of a previous operation.' }, { status: 400 })
    }
    if (!work_order_id) {
      return NextResponse.json({ error: 'Select the Linked Work Order before choosing accepted returns.' }, { status: 400 })
    }
    const laterCheck = await resolveLaterOpSelection(service, { workOrderId: work_order_id, selections: laterSelections })
    if (!laterCheck.ok) return NextResponse.json({ error: laterCheck.error }, { status: laterCheck.status })
    laterResolved = laterCheck.resolved
  }

  // Customer Order No., BOM Line No. and Source Type always come from the parent Work Order,
  // never from the request body. The operation must belong to that same Work Order.
  const linked = await getWoLinkedInfo(service, work_order_id)
  if (linked.error) return NextResponse.json({ error: linked.error }, { status: 400 })
  const operationLink = await resolveWoOperationId(
    service,
    work_order_id,
    replacementCtx ? replacementCtx.firstOpId : laterResolved ? laterResolved.nextOperationId : work_order_operation_id,
    replacementCtx || laterResolved ? null : operation_code,
  )
  if (operationLink.error) return NextResponse.json({ error: operationLink.error }, { status: 400 })

  // Section 3: with a linked Work Order, the component, category and UOM always come from that Work
  // Order (never from the request body), and JO Qty follows the normal first-JO rule.
  const woComponent = await getWoComponentInfo(service, work_order_id)
  if (woComponent.error) return NextResponse.json({ error: woComponent.error }, { status: 400 })
  const component = woComponent.info
  if (replacementCtx && component?.inventory_item_id && replacementCtx.need.inventory_item_id
      && component.inventory_item_id !== replacementCtx.need.inventory_item_id) {
    return NextResponse.json({ error: 'The replacement need belongs to a different component than this Work Order.' }, { status: 400 })
  }
  if (laterResolved && component?.component_code) {
    const wrongPart = laterResolved.rows.find(r => r.component_code && r.component_code !== component.component_code)
    if (wrongPart) {
      return NextResponse.json({ error: `Return GRN ${wrongPart.grn_number ?? ''} is for a different component than this Work Order.` }, { status: 409 })
    }
  }
  const joQtyResolved = replacementCtx
    ? { qty: replacementCtx.need.non_reusable_qty, source: 'manual' as const }
    : laterResolved
    ? { qty: laterResolved.totalQty, source: 'manual' as const }
    : component
    ? await resolveJoQty(service, {
        workOrderId: work_order_id,
        workOrderQty: component.work_order_qty,
        operationId: operationLink.id,
        submittedQty: Number(job_order_qty) || 0,
      })
    : { qty: Number(job_order_qty) || 0, source: 'manual' as const }
  // Section 12: QC Required always comes from the component's Item Master, never from the request body.
  const qcRequiredFromItem = await getItemQcRequired(
    service,
    component ? component.inventory_item_id : inventory_item_id,
  )
  const legacyPair = legacyDrawingPair(drawingRows)
  const releaseSendFields = buildReleaseSendFields(user.id)

  // Section 4: with a linked Work Order operation, Operation Code / Name, Vendor Work Centre and
  // Operation Description always come from that operation (never from the request body).
  const operationSource = await getWoOperationInfo(service, work_order_id, operationLink.id)
  if (operationSource.error) return NextResponse.json({ error: operationSource.error }, { status: 400 })
  const inheritedOperation = operationSource.info
    ? inheritedOperationFields(operationSource.info)
    : {
        operation_code: operation_code || null,
        operation_name: operation_name || null,
        vendor_work_centre: vendor_work_centre || null,
        operation_description: operation_description || null,
      }
  if (isRelease && !String(inheritedOperation.vendor_work_centre ?? '').trim()) {
    return NextResponse.json(
      { error: vendorWorkCentreBlockMessage(inheritedOperation.operation_code, Boolean(operationLink.id)) },
      { status: 400 },
    )
  }
  if (isRelease && work_order_id && !operationLink.id) {
    return NextResponse.json(
      { error: 'Release blocked: this Job Order is not linked to a fixed operation of its Work Order, so the return GRN could not resolve the process. Select an operation from the Work Order. Nothing was sent.' },
      { status: 400 },
    )
  }
  const routingRef = work_order_id && (await routingRefColumnsReady(service))
    ? await getWoRoutingRef(service, work_order_id)
    : null

  // Section 5: Vendor Code / Name come from the selected Vendor Master record. Release needs a vendor.
  const vendorColumnsReady = await vendorColumnReady(service)
  if (vendor_id && !vendorColumnsReady) {
    return NextResponse.json({ error: JO_SETUP_HINT }, { status: 500 })
  }
  const vendorResolved = await resolveVendorFields(service, {
    vendorId: vendor_id || null,
    contacts: { contact_person, phone, email },
  })
  if (vendorResolved.error) return NextResponse.json({ error: vendorResolved.error }, { status: 400 })
  if (isRelease && !vendorResolved.fields?.vendor_id) {
    return NextResponse.json({ error: VENDOR_REQUIRED_MESSAGE }, { status: 400 })
  }
  const { vendor_id: resolvedVendorId, ...vendorTextFields } = vendorResolved.fields ?? {}

  // Section 6: a normal first JO takes its material from the confirmed Stores issue, never from the request.
  // A replacement JO instead takes only the new Stores issue made for its own Replacement request.
  const replacementSource = replacementCtx
    ? await getReplacementMaterialSource(service, {
        workOrderId: work_order_id,
        grnLineItemId: replacementCtx.need.grn_line_item_id,
        chosenLineIds: Array.isArray(replacement_material_choices) ? replacement_material_choices.map(String) : [],
      })
    : null
  const materialSource = replacementSource
    ?? (work_order_id && !laterResolved
      ? await getJoMaterialSource(service, { workOrderId: work_order_id, operationId: operationLink.id })
      : null)
  if (isRelease) {
    const materialBlock = replacementSource
      ? replacementReleaseBlockMessage(replacementSource)
      : materialReleaseBlockMessage(materialSource)
    if (materialBlock) return NextResponse.json({ error: materialBlock }, { status: 400 })
  }

  // Insert JO header (jo_number is always assigned by the database)
  const { data: jo, error: joErr } = await service
    .from('job_orders')
    .insert({
      jo_date:              joDateValue,
      // A release is saved as a Draft first; the atomic send step below releases it once the rows are saved.
      status:               isRelease ? 'Draft' : requestedStatus,
      priority:             requestedPriority,
      work_order_id:        work_order_id        || null,
      work_order_operation_id: operationLink.id,
      order_id:             linked.info?.order_id          ?? null,
      customer_order_no:    linked.info?.customer_order_no ?? null,
      bom_line_no:          linked.info?.bom_line_no       ?? null,
      source_type:          linked.info?.source_type       ?? null,
      inventory_item_id:    (component ? component.inventory_item_id : inventory_item_id) || null,
      component_code:       (component ? component.component_code : component_code)       || null,
      component_name:       (component ? component.component_name : component_name)       || null,
      component_category:   (component ? component.component_category : component_category) || null,
      uom:                  (component ? component.uom : uom)                  || null,
      drawing_no:           legacyPair.drawing_no,
      revision_no:          legacyPair.revision_no,
      job_order_qty:        joQtyResolved.qty,
      completed_qty:        Number(completed_qty)   || 0,
      ...inheritedOperation,
      ...(routingRef ?? {}),
      operation_to_be_done: operation_to_be_done || null,
      ...vendorTextFields,
      ...(vendorColumnsReady ? { vendor_id: resolvedVendorId ?? null } : {}),
      special_instructions: special_instructions || null,
      expected_return_date: String(expected_return_date ?? '').trim() || null,
      rate_reference_po_no: rate_reference_po_no || null,
      transport_terms:      transport_terms      || 'To Pay',
      payment_terms:        payment_terms        || '30 Days',
      ...(qcRequiredFromItem ? { qc_required: qcRequiredFromItem } : {}),
      ...(replacementCtx ? replacementHeaderFields(replacementCtx.need) : {}),
      remarks:              remarks              || null,
      created_by:           user.id,
    })
    .select('id, jo_number')
    .single()

  if (joErr || !jo) {
    if (replacementCtx && joErr?.code === '23505') {
      return NextResponse.json({ error: 'A replacement Job Order already exists for this rejection. Reload and reopen it.' }, { status: 409 })
    }
    if (replacementCtx && /replacement_/i.test(joErr?.message ?? '')) {
      return NextResponse.json({ error: 'Replacement Job Orders need database script 190_job_order_direct_replacement.sql to be run first. Nothing was saved.' }, { status: 500 })
    }
    const message = needsJoSetup(joErr?.message) ? JO_SETUP_HINT : (joErr?.message ?? 'Failed to create job order.')
    return NextResponse.json({ error: message }, { status: 500 })
  }

  if (drawingRows.length > 0) {
    const drawingErr = await saveJoDrawings(service, {
      id: jo.id,
      work_order_id: work_order_id || null,
      inventory_item_id: (component ? component.inventory_item_id : inventory_item_id) || null,
      work_order_operation_id: operationLink.id,
      operation_code: inheritedOperation.operation_code,
    }, drawingRows)
    if (drawingErr) {
      return NextResponse.json({ error: `Job Order ${jo.jo_number} was created, but its drawing rows could not be saved: ${drawingErr}` }, { status: 500 })
    }
  }

  await recordJoEvent(service, {
    joId: jo.id,
    userId: user.id,
    action: 'Draft Saved',
    details: `JO Date ${joDateValue}`,
  })

  // Insert materials: a normal first JO saves the confirmed Stores issue lines; any other JO saves the submitted rows
  if (laterResolved) {
    const laterErr = await saveLaterOpSelection(service, {
      joId: jo.id,
      inventoryItemId: (component ? component.inventory_item_id : inventory_item_id) || null,
      resolved: laterResolved,
    })
    if (laterErr) {
      return NextResponse.json({ error: `Job Order ${jo.jo_number} was created, but its selected returns could not be saved: ${laterErr}` }, { status: 500 })
    }
  } else if (materialSource?.normal_first_jo) {
    if (!materialSource.error && materialSource.rows.length > 0) {
      const { error: matErr } = await service
        .from('job_order_materials')
        .insert(materialSource.rows.map(r => sourceRowToMaterialInsert(jo.id, r)))
      if (matErr) {
        return NextResponse.json({ error: `Job Order ${jo.jo_number} was created, but its material rows could not be saved: ${matErr.message}` }, { status: 500 })
      }
    }
  } else if (Array.isArray(materials) && materials.length > 0) {
    const matRows = materials.map((m: any) => ({
      job_order_id:      jo.id,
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

  if (isRelease) {
    const sent = await sendJobOrderAtomically(service, { joId: jo.id, userId: user.id, replacement: Boolean(replacementCtx), laterOp: Boolean(laterResolved) })
    if (!sent.ok) {
      return NextResponse.json(
        { error: `Job Order ${jo.jo_number} was saved as a Draft but not released. ${sent.error}` },
        { status: sent.status },
      )
    }
    if (!sent.alreadySent) {
      const sentDate = sent.sentDate ?? releaseSendFields.sent_date
      await recordJoEvent(service, {
        joId: jo.id,
        userId: user.id,
        action: 'Released',
        details: `JO Date ${joDateValue}. Released and sent. Sent Date ${sentDate}`,
      })
      await recordWoJoSent(service, {
        woId: work_order_id || null,
        userId: user.id,
        joNumber: jo.jo_number,
        operationCode: inheritedOperation.operation_code,
        sentDate,
      })
    }
  }

  return NextResponse.json({ jobOrder: jo }, { status: 201 })
}

// PATCH /api/job-orders — update status of a job order
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const {
    id,
    jo_number: _jo_number, jo_date: _jo_date, priority: _priority,
    released_at: _released_at, released_by: _released_by,
    sent_at: _sent_at, sent_by: _sent_by, sent_date: _sent_date,
    work_order_id: _work_order_id, work_order_operation_id: _work_order_operation_id,
    order_id: _order_id, customer_order_no: _customer_order_no,
    bom_line_no: _bom_line_no, source_type: _source_type,
    operation_code: _operation_code, operation_name: _operation_name,
    vendor_work_centre: _vendor_work_centre, operation_description: _operation_description,
    routing_id: _routing_id, routing_code: _routing_code, routing_revision: _routing_revision,
    ...updates
  } = body
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })
  if (updates.status === 'Released') {
    return NextResponse.json({ error: 'Use Release & Send on the Job Order form to release.' }, { status: 400 })
  }

  const service = getServiceClient()
  const { data, error } = await service
    .from('job_orders')
    .update(updates)
    .eq('id', id)
    .select('id, jo_number, status')
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ jobOrder: data })
}
