import { istDateOf } from '@/lib/job-order-date'
import { recordWoEvent } from '@/lib/work-order-history'

/**
 * Actual Release date (India calendar date) of a Work Order: the date of its first real
 * "Released" history event. Work Orders released before history existed fall back to their
 * creation date. A Work Order that was never released has no Release date (null).
 */
export async function getWoReleaseDate(
  service: any,
  workOrderId: string | null | undefined,
): Promise<{ date: string | null; error?: string }> {
  if (!workOrderId) return { date: null }

  const { data: events, error: histErr } = await service
    .from('work_order_history')
    .select('event_at')
    .eq('wo_id', workOrderId)
    .eq('action', 'Released')
    .order('event_at', { ascending: true })
    .limit(1)

  if (!histErr && (events ?? []).length > 0) return { date: istDateOf(events[0].event_at) }

  const { data: wo, error: woErr } = await service
    .from('work_orders')
    .select('status, created_at')
    .eq('id', workOrderId)
    .maybeSingle()
  if (woErr) return { date: null, error: woErr.message }
  if (!wo) return { date: null, error: 'Linked Work Order not found.' }

  const isDraft = String(wo.status ?? '').trim().toLowerCase() === 'draft'
  if (isDraft || !wo.created_at) return { date: null }
  return { date: istDateOf(wo.created_at) }
}

/**
 * Records a real Job Order action. The event time is the database time, never the JO Date.
 * Failures (e.g. script 175 not yet run) never break the action that already happened.
 */
export interface JoHistoryChange { field: string; previous: string; new: string }

export async function recordJoEvent(
  service: any,
  input: {
    joId: string
    userId: string
    action: string
    details?: string | null
    reason?: string | null
    changes?: JoHistoryChange[]
    relatedEventId?: string | null
  },
): Promise<string | null> {
  try {
    const { data: profile } = await service
      .from('profiles')
      .select('name, email')
      .eq('id', input.userId)
      .maybeSingle()
    const base = {
      jo_id: input.joId,
      user_id: input.userId,
      user_name: profile?.name || profile?.email || null,
      action: input.action,
      details: input.details || null,
    }
    const extras: Record<string, unknown> = {}
    if (input.reason) extras.reason = input.reason
    if (input.changes && input.changes.length > 0) extras.changes = input.changes
    if (input.relatedEventId) extras.related_event_id = input.relatedEventId

    let { error } = await service.from('job_order_history').insert({ ...base, ...extras })
    if (error && Object.keys(extras).length > 0) {
      // Script 181 not yet run: keep the evidence by folding it into the details text
      const parts = [
        input.details,
        input.reason ? `Reason: ${input.reason}` : null,
        ...(input.changes ?? []).map(c => `${c.field}: ${c.previous || '(empty)'} -> ${c.new || '(empty)'}`),
      ].filter(Boolean)
      ;({ error } = await service.from('job_order_history').insert({ ...base, details: parts.join('. ') || null }))
    }
    return error ? error.message : null
  } catch (e: any) {
    return e?.message ?? 'Could not record history event.'
  }
}

/** History for one Job Order, newest first. Falls back to the original columns until script 181 is run. */
export async function getJoHistory(service: any, joId: string): Promise<any[]> {
  const extended = await service
    .from('job_order_history')
    .select('id, event_at, user_name, action, details, reason, changes, related_event_id')
    .eq('jo_id', joId)
    .order('event_at', { ascending: false })
  if (!extended.error) return extended.data ?? []
  const basic = await service
    .from('job_order_history')
    .select('id, event_at, user_name, action, details')
    .eq('jo_id', joId)
    .order('event_at', { ascending: false })
  return basic.data ?? []
}

/** Internal Remarks / Notes for one Job Order, oldest first. Empty until script 181 is run. */
export async function getJoNotes(service: any, joId: string): Promise<any[]> {
  const { data, error } = await service
    .from('job_order_notes')
    .select('id, created_at, user_name, note')
    .eq('jo_id', joId)
    .order('created_at', { ascending: true })
  return error ? [] : (data ?? [])
}

const CHANGE_LABELS: Record<string, string> = {
  jo_date: 'JO Date',
  priority: 'Priority',
  component_code: 'Component Code',
  job_order_qty: 'JO Qty',
  operation_code: 'Operation Code',
  vendor_name: 'Vendor',
  contact_person: 'Contact Person',
  phone: 'Phone',
  email: 'Email',
  special_instructions: 'Special Instructions',
  material_issue_date: 'Material Issue Date',
  expected_return_date: 'Expected Return Date',
  rate_reference_po_no: 'Rate Reference',
  transport_required: 'Transport Required',
  transport_terms: 'Transport Terms',
  payment_terms: 'Payment Terms',
  inspection_on_return: 'Inspection on Return',
  qc_required: 'QC Required',
}

function changeText(v: unknown): string {
  const s = String(v ?? '').trim()
  return s.length > 120 ? `${s.slice(0, 120)}...` : s
}

/**
 * What a save actually changed: the values about to be written compared with what is saved.
 * Only fields present in the write are compared, so untouched fields never appear.
 */
export function diffJoChanges(existing: Record<string, any>, updates: Record<string, any>): JoHistoryChange[] {
  const out: JoHistoryChange[] = []
  for (const [key, label] of Object.entries(CHANGE_LABELS)) {
    if (updates[key] === undefined) continue
    const before = existing[key]
    const after = updates[key]
    const same = key === 'job_order_qty'
      ? Number(before ?? 0) === Number(after ?? 0)
      : changeText(before) === changeText(after)
    if (!same) out.push({ field: label, previous: changeText(before), new: changeText(after) })
  }
  return out
}

/** Why a sent Job Order cannot be cancelled here, or null when it is eligible. */
export async function getCancelBlockMessage(service: any, existing: Record<string, any>): Promise<string | null> {
  const status = String(existing.status ?? '').trim().toLowerCase()
  if (['completed', 'closed', 'received'].includes(status)) {
    return `A ${existing.status} Job Order cannot be cancelled.`
  }
  if (
    (existing.material_issue_status && existing.material_issue_status !== 'Not Issued')
    || Number(existing.issued_qty ?? 0) > 0
    || Number(existing.returned_qty ?? 0) > 0
  ) {
    return 'This Job Order has material issue / return records, so it cannot be cancelled as a mistaken send.'
  }
  const { count, error } = await service
    .from('jo_vendor_returns')
    .select('id', { count: 'exact', head: true })
    .eq('job_order_id', existing.id)
  if (!error && (count ?? 0) > 0) {
    return 'This Job Order has vendor return records, so it cannot be cancelled as a mistaken send.'
  }
  return null
}

/** The sending entry a cancellation refers to: the latest "Released" history entry of the Job Order. */
export async function findSendingEventId(service: any, joId: string): Promise<string | null> {
  const { data } = await service
    .from('job_order_history')
    .select('id')
    .eq('jo_id', joId)
    .eq('action', 'Released')
    .order('event_at', { ascending: false })
    .limit(1)
  return data?.[0]?.id ?? null
}

export const JO_SETUP_HINT =
  'Run database scripts 175_job_order_section1.sql, 176_job_order_section2.sql, 177_job_order_section3.sql, 178_job_order_release_send.sql, 179_job_order_section4_operation.sql, 180_job_order_section5_6_vendor_material.sql and 181_job_order_section9_history_notes.sql first.'

export function needsJoSetup(message: string | undefined): boolean {
  return /released_at|released_by|sent_at|sent_by|sent_date|customer_order_no|work_order_operation_id|job_order_drawings|vendor_id|stores_issue|cancel_reason|cancelled_at|cancelled_by/i.test(message ?? '')
}

/**
 * Values recorded by a successful Release & Send. The Sent Date is the India calendar date of the
 * real action time, never the JO Date.
 */
export function buildReleaseSendFields(userId: string) {
  const now = new Date().toISOString()
  return {
    released_at: now,
    released_by: userId,
    sent_at: now,
    sent_by: userId,
    sent_date: istDateOf(now),
  }
}

export const JO_SEND_SETUP_HINT =
  'Release & Send needs database script 182_job_order_release_send_posting.sql to be run first. Nothing was sent.'

function rpcFunctionMissing(error: { code?: string; message?: string } | null | undefined): boolean {
  return Boolean(error) && (
    error!.code === 'PGRST202'
    || error!.code === '42883'
    || /could not find the function|does not exist/i.test(error!.message ?? '')
  )
}

/**
 * The one sending event: revalidates the saved Draft, rechecks the Stores-issued sources, posts the stock effect and
 * the vendor-tracking entry and marks the JO Released with its automatic Sent Date, all in one database transaction.
 */
export async function sendJobOrderAtomically(
  service: any,
  input: { joId: string; userId: string; replacement?: boolean; laterOp?: boolean },
): Promise<{ ok: true; alreadySent: boolean; sentDate: string | null } | { ok: false; error: string; status: number }> {
  // A replacement JO goes through the guarded wrapper (script 190), a later-operation JO through its source-checking
  // wrapper (script 191); every other JO uses the original function.
  const { data, error } = await service.rpc(
    input.replacement
      ? 'jo_release_and_send_guarded'
      : input.laterOp
      ? 'jo_release_and_send_later_op'
      : 'jo_release_and_send',
    { p_jo_id: input.joId, p_user_id: input.userId },
  )
  if (error) {
    if (rpcFunctionMissing(error)) {
      return {
        ok: false,
        error: input.replacement
          ? 'Sending a replacement Job Order needs database script 190_job_order_direct_replacement.sql to be run first. Nothing was sent.'
          : input.laterOp
          ? 'Sending a later-operation Job Order needs database script 191_job_order_later_operation_sources.sql to be run first. Nothing was sent.'
          : JO_SEND_SETUP_HINT,
        status: 500,
      }
    }
    return { ok: false, error: error.message ?? 'The Job Order could not be sent. Nothing was sent.', status: 409 }
  }
  return { ok: true, alreadySent: Boolean(data?.already_sent), sentDate: data?.sent_date ?? null }
}

/**
 * Cancels a mistaken send: reverses only this JO's stock / vendor-tracking postings once and marks the JO
 * Cancelled, in one database transaction. When script 182 has not been run, no posting can exist, so the
 * caller continues with the ordinary cancellation.
 */
export async function cancelSentJobOrderAtomically(
  service: any,
  input: { joId: string; userId: string; reason: string },
): Promise<{ ok: true; setupMissing: boolean } | { ok: false; error: string; status: number }> {
  const { error } = await service.rpc('jo_cancel_sent', { p_jo_id: input.joId, p_user_id: input.userId, p_reason: input.reason })
  if (error) {
    if (rpcFunctionMissing(error)) return { ok: true, setupMissing: true }
    return { ok: false, error: error.message ?? 'The Job Order could not be cancelled. Nothing was cancelled.', status: 409 }
  }
  return { ok: true, setupMissing: false }
}

/**
 * Updates linked Work Order tracking after a successful Release & Send: one real Work Order history
 * event naming the Job Order and operation. Called only after the JO update has succeeded; a failure
 * here never undoes the send.
 */
export async function recordWoJoSent(
  service: any,
  input: { woId: string | null | undefined; userId: string; joNumber: string | null; operationCode?: string | null; sentDate: string },
): Promise<string | null> {
  if (!input.woId) return null
  return recordWoEvent(service, {
    woId: input.woId,
    userId: input.userId,
    action: 'Job Order Sent',
    details: `${input.joNumber ?? 'Job Order'}${input.operationCode ? ` (${input.operationCode})` : ''} released and sent. Sent Date ${input.sentDate}`,
  })
}

export interface WoLinkedInfo {
  order_id: string | null
  customer_order_no: string | null
  bom_line_no: string | null
  source_type: string | null
}

/**
 * Section 2 values owned by the parent Work Order. The JO never accepts these from the client;
 * they are always read from the Work Order itself.
 */
export async function getWoLinkedInfo(
  service: any,
  workOrderId: string | null | undefined,
): Promise<{ info: WoLinkedInfo | null; error?: string }> {
  if (!workOrderId) return { info: null }
  const { data: wo, error } = await service
    .from('work_orders')
    .select('order_id, customer_order_no, bom_line_no, source_type')
    .eq('id', workOrderId)
    .maybeSingle()
  if (error) return { info: null, error: error.message }
  if (!wo) return { info: null, error: 'Linked Work Order not found.' }

  let customerOrderNo: string | null = wo.customer_order_no || null
  if (!customerOrderNo && wo.order_id) {
    const { data: order } = await service
      .from('orders')
      .select('order_number')
      .eq('id', wo.order_id)
      .maybeSingle()
    customerOrderNo = order?.order_number || null
  }

  return {
    info: {
      order_id: wo.order_id ?? null,
      customer_order_no: customerOrderNo,
      bom_line_no: wo.bom_line_no || null,
      source_type: wo.source_type || null,
    },
  }
}

/**
 * Resolves the Work Order operation a JO is connected to. An explicit operation id must belong
 * to the same Work Order. Without one, the operation is matched by operation code (if any).
 */
export async function resolveWoOperationId(
  service: any,
  workOrderId: string | null | undefined,
  operationId: string | null | undefined,
  operationCode: string | null | undefined,
): Promise<{ id: string | null; error?: string }> {
  if (!workOrderId) return { id: null }

  if (operationId) {
    const { data, error } = await service
      .from('work_order_routing_operations')
      .select('id')
      .eq('id', operationId)
      .eq('work_order_id', workOrderId)
      .maybeSingle()
    if (error) return { id: null, error: error.message }
    if (!data) return { id: null, error: 'Selected operation does not belong to the linked Work Order.' }
    return { id: data.id }
  }

  const code = String(operationCode ?? '').trim()
  if (!code) return { id: null }
  const { data } = await service
    .from('work_order_routing_operations')
    .select('id')
    .eq('work_order_id', workOrderId)
    .eq('operation_code', code)
    .order('seq_no', { ascending: true })
    .limit(1)
  return { id: data?.[0]?.id ?? null }
}

// ─── Section 3 — Component Information ───────────────────────────────────────

export interface WoComponentInfo {
  inventory_item_id: string | null
  component_code: string | null
  component_name: string | null
  component_category: string | null
  uom: string | null
  work_order_qty: number
}

/**
 * Component identity and UOM are owned by the parent Work Order. The JO never accepts them from
 * the client when a Work Order is linked; they are always read from the Work Order itself.
 */
export async function getWoComponentInfo(
  service: any,
  workOrderId: string | null | undefined,
): Promise<{ info: WoComponentInfo | null; error?: string }> {
  if (!workOrderId) return { info: null }
  const { data: wo, error } = await service
    .from('work_orders')
    .select('inventory_item_id, component_code, component_name, component_category, uom, work_order_qty')
    .eq('id', workOrderId)
    .maybeSingle()
  if (error) return { info: null, error: error.message }
  if (!wo) return { info: null, error: 'Linked Work Order not found.' }
  return {
    info: {
      inventory_item_id: wo.inventory_item_id ?? null,
      component_code: wo.component_code ?? null,
      component_name: wo.component_name ?? null,
      component_category: wo.component_category ?? null,
      uom: wo.uom ?? null,
      work_order_qty: Number(wo.work_order_qty) || 0,
    },
  }
}

export const JO_TRANSPORT_TERMS = ['To Pay', 'Paid']

/**
 * Transport Terms accepts only To Pay / Paid. A value that is already saved on the JO (legacy data) may be
 * re-sent unchanged so an existing Draft can still be saved.
 */
export function validateTransportTerms(value: unknown, existing?: string | null): string | null {
  const v = String(value ?? '').trim()
  if (!v || JO_TRANSPORT_TERMS.includes(v)) return null
  if (existing && v === existing) return null
  return 'Transport Terms must be To Pay or Paid.'
}

/**
 * QC Required on a JO is never typed by a user. It is the component's Item Master QC Required value
 * (Yes / No). Returns null when the item or its flag is unknown so the caller can leave the stored value alone.
 */
export async function getItemQcRequired(
  service: any,
  inventoryItemId: string | null | undefined,
): Promise<'Yes' | 'No' | null> {
  if (!inventoryItemId) return null
  const { data, error } = await service
    .from('inventory_items')
    .select('qc_required')
    .eq('id', inventoryItemId)
    .maybeSingle()
  if (error || !data || typeof data.qc_required !== 'boolean') return null
  return data.qc_required ? 'Yes' : 'No'
}

/**
 * JO Qty rule.
 * - Normal first JO (first routing operation of the Work Order, or no operation resolved yet, and no
 *   other active JO already on that operation): the full Work Order Qty.
 * - Later operation, or an operation that already has another active JO (split / partial / rework /
 *   replacement paths): the quantity is NOT overridden here. Later-operation quantity must come from
 *   the eligible accepted output of the preceding operation; that source is not connected yet, so the
 *   submitted quantity is kept untouched.
 */
export async function resolveJoQty(
  service: any,
  input: {
    workOrderId: string
    workOrderQty: number
    operationId: string | null
    excludeJoId?: string
    submittedQty: number
  },
): Promise<{ qty: number; source: 'work_order' | 'manual' }> {
  const manual = { qty: input.submittedQty, source: 'manual' as const }

  const { data: ops, error: opsErr } = await service
    .from('work_order_routing_operations')
    .select('id, seq_no')
    .eq('work_order_id', input.workOrderId)
    .order('seq_no', { ascending: true })
  if (opsErr) return manual
  if (input.operationId && (ops ?? []).length > 0 && ops[0].id !== input.operationId) return manual

  let others = service
    .from('job_orders')
    .select('id')
    .eq('work_order_id', input.workOrderId)
    .neq('status', 'Cancelled')
    .limit(1)
  others = input.operationId
    ? others.eq('work_order_operation_id', input.operationId)
    : others.is('work_order_operation_id', null)
  if (input.excludeJoId) others = others.neq('id', input.excludeJoId)
  const { data: existing, error: othersErr } = await others
  if (othersErr || (existing ?? []).length > 0) return manual

  return { qty: input.workOrderQty, source: 'work_order' }
}

export interface JoDrawingRow {
  drawing_no: string
  revision_no: string
}

/** Normalises submitted drawing rows. Returns null when the caller did not send a drawings array. */
export function cleanDrawingRows(input: unknown): JoDrawingRow[] | null {
  if (!Array.isArray(input)) return null
  return input
    .map((r: any) => ({
      drawing_no: String(r?.drawing_no ?? '').trim(),
      revision_no: String(r?.revision_no ?? '').trim(),
    }))
    .filter(r => r.drawing_no || r.revision_no)
}

export function hasCompleteDrawingRow(rows: JoDrawingRow[]): boolean {
  return rows.some(r => r.drawing_no && r.revision_no)
}

export const DRAWING_REQUIRED_MESSAGE =
  'Add at least one complete Drawing No. and Revision No. row before releasing.'

/** True once script 177 has been run. */
export async function drawingsTableReady(service: any): Promise<boolean> {
  const { error } = await service.from('job_order_drawings').select('id').limit(1)
  return !error
}

/**
 * Saved drawing rows of a JO, in entry order. A JO saved before multiple rows existed falls back to
 * its single legacy Drawing No. / Revision No. so nothing already saved disappears.
 */
export async function getJoDrawings(
  service: any,
  joId: string,
  legacy?: { drawing_no?: string | null; revision_no?: string | null },
): Promise<{ id: string; drawing_no: string; revision_no: string }[]> {
  const { data, error } = await service
    .from('job_order_drawings')
    .select('id, drawing_no, revision_no')
    .eq('job_order_id', joId)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true })
  const rows = !error && Array.isArray(data) ? data : []
  if (rows.length > 0) {
    return rows.map((r: any) => ({ id: r.id, drawing_no: r.drawing_no ?? '', revision_no: r.revision_no ?? '' }))
  }
  const legacyNo = String(legacy?.drawing_no ?? '').trim()
  const legacyRev = String(legacy?.revision_no ?? '').trim()
  return legacyNo || legacyRev ? [{ id: 'legacy', drawing_no: legacyNo, revision_no: legacyRev }] : []
}

/** Replaces a Draft JO's drawing rows, saving each against the JO's component and selected operation. */
export async function saveJoDrawings(
  service: any,
  jo: {
    id: string
    work_order_id: string | null
    inventory_item_id: string | null
    work_order_operation_id: string | null
    operation_code: string | null
  },
  rows: JoDrawingRow[],
): Promise<string | null> {
  const { error: delErr } = await service.from('job_order_drawings').delete().eq('job_order_id', jo.id)
  if (delErr) return delErr.message
  if (rows.length === 0) return null
  const { error: insErr } = await service.from('job_order_drawings').insert(
    rows.map((r, i) => ({
      job_order_id: jo.id,
      work_order_id: jo.work_order_id ?? null,
      inventory_item_id: jo.inventory_item_id ?? null,
      work_order_operation_id: jo.work_order_operation_id ?? null,
      operation_code: jo.operation_code ?? null,
      drawing_no: r.drawing_no || null,
      revision_no: r.revision_no || null,
      sort_order: i,
    })),
  )
  return insErr ? insErr.message : null
}

/** The first row (complete one preferred) mirrored into the legacy single-pair columns. */
export function legacyDrawingPair(rows: JoDrawingRow[]): { drawing_no: string | null; revision_no: string | null } {
  const pick = rows.find(r => r.drawing_no && r.revision_no) ?? rows[0]
  return { drawing_no: pick?.drawing_no || null, revision_no: pick?.revision_no || null }
}

// ─── Section 4 — Operation Information ───────────────────────────────────────

export interface WoOperationInfo {
  id: string
  operation_code: string | null
  operation_name: string | null
  vendor_work_centre: string | null
  operation_description: string | null
}

/**
 * Operation facts owned by the Work Order's own (referenced) routing operation. The JO never accepts
 * these from the client when an operation is linked. Vendor Work Centre is the operation's work centre;
 * Operation Description is the operation's Remarks. Blank sources stay blank (nothing is invented).
 */
export async function getWoOperationInfo(
  service: any,
  workOrderId: string | null | undefined,
  operationId: string | null | undefined,
): Promise<{ info: WoOperationInfo | null; error?: string }> {
  if (!workOrderId || !operationId) return { info: null }
  const { data: op, error } = await service
    .from('work_order_routing_operations')
    .select('*')
    .eq('id', operationId)
    .eq('work_order_id', workOrderId)
    .maybeSingle()
  if (error) return { info: null, error: error.message }
  if (!op) return { info: null, error: 'Selected operation does not belong to the linked Work Order.' }
  const clean = (v: unknown) => String(v ?? '').trim() || null
  return {
    info: {
      id: op.id,
      operation_code: clean(op.operation_code),
      operation_name: clean(op.operation_name),
      vendor_work_centre: clean(op.work_center_code),
      operation_description: clean(op.remarks),
    },
  }
}

export function inheritedOperationFields(info: WoOperationInfo) {
  return {
    operation_code: info.operation_code,
    operation_name: info.operation_name,
    vendor_work_centre: info.vendor_work_centre,
    operation_description: info.operation_description,
  }
}

export function clearedOperationFields() {
  return { operation_code: null, operation_name: null, vendor_work_centre: null, operation_description: null }
}

/** Why a release is blocked when the inherited Vendor Work Centre is missing. */
export function vendorWorkCentreBlockMessage(operationCode: string | null | undefined, hasOperation: boolean): string {
  if (!hasOperation) {
    return 'Release blocked: select the Linked Work Order and one of its operations so the Vendor Work Centre can be taken from its routing.'
  }
  return `Release blocked: operation ${operationCode || ''} has no Vendor Work Centre defined in the routing it was taken from. `
    + 'Define the work centre for that operation in the Work Order routing operations (Routing Master); it cannot be typed on the Job Order.'
}

export interface WoRoutingRef {
  routing_id: string | null
  routing_code: string | null
  routing_revision: string | null
}

/** Routing the parent Work Order was frozen against (not the live Routing Master). */
export async function getWoRoutingRef(
  service: any,
  workOrderId: string | null | undefined,
): Promise<WoRoutingRef | null> {
  if (!workOrderId) return null
  const { data, error } = await service
    .from('work_orders')
    .select('routing_id, routing_code, routing_revision')
    .eq('id', workOrderId)
    .maybeSingle()
  if (error || !data) return null
  if (!data.routing_id && !data.routing_code) return null
  return {
    routing_id: data.routing_id ?? null,
    routing_code: data.routing_code ?? null,
    routing_revision: data.routing_revision ?? null,
  }
}

/** True once script 179 has been run, so routing references are only written when they can be stored. */
export async function routingRefColumnsReady(service: any): Promise<boolean> {
  const { error } = await service.from('job_orders').select('routing_id, routing_code, routing_revision').limit(1)
  return !error
}

// ─── Section 5 — Vendor Information ──────────────────────────────────────────

export const VENDOR_REQUIRED_MESSAGE =
  'Release blocked: select an existing vendor from the Vendor Master in Vendor Information before Release & Send.'

export const VENDOR_FIELDS = ['vendor_id', 'vendor_code', 'vendor_name', 'contact_person', 'phone', 'email'] as const

/** True once script 180 has been run, so the vendor link can be stored. */
export async function vendorColumnReady(service: any): Promise<boolean> {
  const { error } = await service.from('job_orders').select('vendor_id').limit(1)
  return !error
}

interface VendorMasterRow {
  id: string
  party_type: string | null
  code: string | null
  name: string | null
  contact_person: string | null
  phone: string | null
  email: string | null
  status: string | null
  approval_status: string | null
}

/**
 * Resolves the vendor fields a Draft Job Order saves. Code and Name always come from the selected
 * Vendor Master record (never from the request). Contact Person / Contact No. / Email are the values
 * submitted for this Job Order; when none were submitted for a newly chosen vendor they default to the
 * Vendor Master's values. The Vendor Master itself is only read.
 */
export async function resolveVendorFields(
  service: any,
  input: {
    vendorId: string | null | undefined
    existingVendorId?: string | null
    contacts: { contact_person?: string | null; phone?: string | null; email?: string | null }
  },
): Promise<{ fields?: Record<string, string | null>; error?: string }> {
  const submitted = input.contacts
  const clean = (v: string | null | undefined) => (typeof v === 'string' && v.trim() ? v.trim() : null)

  if (!input.vendorId) {
    return {
      fields: {
        vendor_id: null,
        vendor_code: null,
        vendor_name: null,
        contact_person: clean(submitted.contact_person),
        phone: clean(submitted.phone),
        email: clean(submitted.email),
      },
    }
  }

  const { data, error } = await service
    .from('supplier_vendor_master')
    .select('id, party_type, code, name, contact_person, phone, email, status, approval_status')
    .eq('id', input.vendorId)
    .maybeSingle()
  if (error) return { error: error.message }
  const vendor = data as VendorMasterRow | null
  if (!vendor) return { error: 'Selected vendor was not found in the Vendor Master.' }
  if (vendor.party_type !== 'vendor') return { error: 'Selected record is not a vendor in the Vendor Master.' }

  const changed = input.vendorId !== (input.existingVendorId ?? null)
  if (changed && (vendor.status !== 'active' || vendor.approval_status !== 'approved')) {
    return { error: `Vendor ${vendor.code ?? ''} is not an active, approved vendor and cannot be selected.` }
  }

  const useMaster = (v: string | null | undefined) => (v === undefined ? true : false)
  return {
    fields: {
      vendor_id: vendor.id,
      vendor_code: vendor.code ?? null,
      vendor_name: vendor.name ?? null,
      contact_person: useMaster(submitted.contact_person) ? clean(vendor.contact_person) : clean(submitted.contact_person),
      phone: useMaster(submitted.phone) ? clean(vendor.phone) : clean(submitted.phone),
      email: useMaster(submitted.email) ? clean(vendor.email) : clean(submitted.email),
    },
  }
}

// ─── Section 6 — Material Information ────────────────────────────────────────

export interface JoMaterialSourceRow {
  stores_issue_id: string
  stores_issue_line_id: string
  material_issue_id: string | null
  stock_source_id: string | null
  grn_id: string | null
  grn_number: string | null
  grn_line_item_id: string | null
  heat_source_id: string | null
  testing_entry_id: string | null
  inventory_item_id: string | null
  material_code: string | null
  description: string | null
  heat_batch_no: string | null
  qty: number
  uom: string | null
  issue_date: string | null
  unavailable_reason: string | null
}

export interface JoMaterialMissing {
  item_code: string | null
  item_name: string | null
  planned_qty: number | null
  uom: string | null
}

export interface JoMaterialSource {
  /** Normal first Job Order of the Work Order: material comes from the confirmed Stores issue. */
  normal_first_jo: boolean
  rows: JoMaterialSourceRow[]
  /** Planned Work Order materials with no confirmed Stores issue line. */
  missing: JoMaterialMissing[]
  has_plan: boolean
  issue_date: string | null
  /** Set when the plan, the Stores issue or the link columns could not be read. */
  error: string | null
}

const round3 = (n: number) => Math.round(n * 1000) / 1000

/**
 * Material of a normal first Job Order. It is never typed on the form: it is the Work Order's saved
 * material plan matched against the actual confirmed Stores issue (effective values after any
 * permitted correction). A plan alone is not proof that Stores handed material over, so a planned
 * item without an issue line is reported as missing and nothing is invented for it.
 * Strictly read-only.
 */
export async function getJoMaterialSource(
  service: any,
  input: { workOrderId: string; operationId: string | null; excludeJoId?: string | null },
): Promise<JoMaterialSource> {
  const empty: JoMaterialSource = {
    normal_first_jo: false, rows: [], missing: [], has_plan: false, issue_date: null, error: null,
  }

  const qty = await resolveJoQty(service, {
    workOrderId: input.workOrderId,
    workOrderQty: 0,
    operationId: input.operationId,
    excludeJoId: input.excludeJoId ?? undefined,
    submittedQty: 0,
  })
  if (qty.source !== 'work_order') return empty
  const result: JoMaterialSource = { ...empty, normal_first_jo: true }

  const { data: wo, error: woErr } = await service
    .from('work_orders')
    .select('id, raw_materials')
    .eq('id', input.workOrderId)
    .maybeSingle()
  if (woErr) return { ...result, error: `The Work Order material plan could not be read: ${woErr.message}` }
  if (!wo) return { ...result, error: 'Linked Work Order not found.' }
  const plan = (Array.isArray(wo.raw_materials) ? wo.raw_materials : []) as Record<string, any>[]
  result.has_plan = plan.length > 0

  const { data: issue, error: issueErr } = await service
    .from('stores_wo_issues')
    .select('id, issue_date')
    .eq('work_order_id', input.workOrderId)
    .maybeSingle()
  if (issueErr) {
    return { ...result, error: 'Stores issue records could not be read (Stores issue setup, database script 168, may not have been run).' }
  }

  let lines: Record<string, any>[] = []
  if (issue) {
    result.issue_date = issue.issue_date ?? null
    const { data: lineRows, error: linesErr } = await service
      .from('stores_wo_issue_lines')
      .select('id, line_no, inventory_item_id, item_code, item_name, issued_qty, uom, stock_source_id, material_issue_id, grn_id, grn_number, grn_line_item_id, heat_source_id, testing_entry_id, heat_no')
      .eq('issue_id', issue.id)
      .order('line_no', { ascending: true })
    if (linesErr) return { ...result, error: `The saved Stores issue lines could not be read: ${linesErr.message}` }
    lines = lineRows ?? []

    // Lines issued for a Replacement request belong only to that replacement JO, never to an ordinary one.
    // Best-effort: when script 189 has not been run, there are no such lines.
    const { data: replReqs, error: replReqErr } = await service
      .from('wo_additional_material_requests')
      .select('id')
      .eq('work_order_id', input.workOrderId)
      .eq('purpose', 'Replacement')
    if (!replReqErr && (replReqs ?? []).length > 0) {
      const { data: replLines, error: replLinesErr } = await service
        .from('stores_wo_issue_lines')
        .select('id')
        .in('additional_request_id', (replReqs ?? []).map((r: any) => r.id))
      if (!replLinesErr && (replLines ?? []).length > 0) {
        const exclude = new Set((replLines ?? []).map((r: any) => r.id as string))
        lines = lines.filter(l => !exclude.has(l.id as string))
      }
    }
  }

  // Planned items with no confirmed issue line (matched by inventory item, else by item code)
  result.missing = plan
    .filter(p => !lines.some(l =>
      (p.inventory_item_id && l.inventory_item_id === p.inventory_item_id)
      || (!p.inventory_item_id && p.item_code && l.item_code === p.item_code)))
    .map(p => ({
      item_code: p.item_code ?? null,
      item_name: p.item_name ?? null,
      planned_qty: p.planned_qty === null || p.planned_qty === undefined ? null : Number(p.planned_qty),
      uom: p.uom ?? null,
    }))

  if (lines.length === 0) return result

  // Quantity already returned to / pending return with Stores, per original issue reservation
  const reservationIds = lines.map(l => l.material_issue_id).filter((v): v is string => !!v)
  const returned = new Map<string, number>()
  if (reservationIds.length > 0) {
    const { data: returns, error: returnsErr } = await service
      .from('inventory_material_returns')
      .select('issue_id, quantity, status')
      .in('issue_id', reservationIds)
    if (returnsErr) return { ...result, error: `Saved returns could not be read: ${returnsErr.message}` }
    for (const r of returns ?? []) {
      if (r.status === 'Accepted' || r.status === 'Submitted' || r.status === 'Sent Back for Correction') {
        returned.set(r.issue_id, (returned.get(r.issue_id) ?? 0) + Number(r.quantity))
      }
    }
  }

  // Issue lines already dispatched on another Job Order that has been sent
  const lineIds = lines.map(l => l.id as string)
  const { data: linked, error: linkedErr } = await service
    .from('job_order_materials')
    .select('stores_issue_line_id, job_order_id')
    .in('stores_issue_line_id', lineIds)
  if (linkedErr) {
    return { ...result, error: 'Material links could not be read (run database script 180_job_order_section5_6_vendor_material.sql).' }
  }
  const dispatchedBy = new Map<string, string>()
  const otherJoIds = Array.from(new Set((linked ?? [])
    .map((m: any) => m.job_order_id as string)
    .filter((jid: string) => jid && jid !== input.excludeJoId)))
  if (otherJoIds.length > 0) {
    const { data: others } = await service
      .from('job_orders')
      .select('id, jo_number, sent_date, status')
      .in('id', otherJoIds)
    const sent = new Map<string, string>()
    // A cancelled (mistaken) send is not an actual dispatch
    for (const o of others ?? []) {
      if (o.sent_date && String(o.status ?? '').trim().toLowerCase() !== 'cancelled') {
        sent.set(o.id, o.jo_number ?? 'another Job Order')
      }
    }
    for (const m of linked ?? []) {
      const jn = sent.get(m.job_order_id)
      if (jn) dispatchedBy.set(m.stores_issue_line_id, jn)
    }
  }

  result.rows = lines.map(l => {
    const issued = Number(l.issued_qty)
    const back = l.material_issue_id ? (returned.get(l.material_issue_id) ?? 0) : 0
    let reason: string | null = null
    if (dispatchedBy.has(l.id)) {
      reason = `Already dispatched on ${dispatchedBy.get(l.id)}.`
    } else if (back > 0) {
      reason = `${round3(back)} ${l.uom ?? ''} of this issue has been returned to Stores or is pending return.`.replace(/\s+\./, '.')
    }
    return {
      stores_issue_id: issue!.id as string,
      stores_issue_line_id: l.id as string,
      material_issue_id: l.material_issue_id ?? null,
      stock_source_id: l.stock_source_id ?? null,
      grn_id: l.grn_id ?? null,
      grn_number: l.grn_number ?? null,
      grn_line_item_id: l.grn_line_item_id ?? null,
      heat_source_id: l.heat_source_id ?? null,
      testing_entry_id: l.testing_entry_id ?? null,
      inventory_item_id: l.inventory_item_id ?? null,
      material_code: l.item_code ?? null,
      description: l.item_name ?? null,
      heat_batch_no: l.heat_no ?? null,
      qty: issued,
      uom: l.uom ?? null,
      issue_date: issue!.issue_date ?? null,
      unavailable_reason: reason,
    }
  })
  return result
}

/** Reason Release & Send must be blocked for the material of a normal first Job Order, or null when it can go. */
export function materialReleaseBlockMessage(src: JoMaterialSource | null): string | null {
  if (!src || !src.normal_first_jo) return null
  if (src.error) return `Release blocked: ${src.error}`
  if (src.missing.length > 0) {
    const names = src.missing.map(m => m.item_code || m.item_name || 'unnamed material').join(', ')
    return `Release blocked: Stores has not confirmed the issue of planned material (${names}). `
      + 'Material must be confirmed as issued by Stores against this Work Order before the Job Order can be sent.'
  }
  const unavailable = src.rows.filter(r => r.unavailable_reason)
  if (unavailable.length > 0) {
    return `Release blocked: ${unavailable.map(r => `${r.material_code ?? 'Material'} - ${r.unavailable_reason}`).join(' ')}`
  }
  return null
}

/** Columns of job_order_materials written for a row that came from a confirmed Stores issue line. */
export function sourceRowToMaterialInsert(jobOrderId: string, r: JoMaterialSourceRow) {
  return {
    job_order_id: jobOrderId,
    inventory_item_id: r.inventory_item_id,
    material_code: r.material_code,
    description: r.description,
    heat_batch_no: r.heat_batch_no,
    qty: r.qty,
    uom: r.uom,
    issue_date: r.issue_date,
    stores_issue_id: r.stores_issue_id,
    stores_issue_line_id: r.stores_issue_line_id,
    material_issue_id: r.material_issue_id,
    stock_source_id: r.stock_source_id,
    grn_id: r.grn_id,
    grn_number: r.grn_number,
    grn_line_item_id: r.grn_line_item_id,
    heat_source_id: r.heat_source_id,
    testing_entry_id: r.testing_entry_id,
  }
}

/** True when the Job Order's saved material rows came from a Stores issue (and so are frozen/derived). */
export async function hasInheritedMaterialRows(service: any, jobOrderId: string): Promise<boolean> {
  const { data, error } = await service
    .from('job_order_materials')
    .select('id')
    .eq('job_order_id', jobOrderId)
    .not('stores_issue_line_id', 'is', null)
    .limit(1)
  if (!error && (data ?? []).length > 0) return true

  // A later-operation JO's processed-part rows (script 191) are frozen the same way.
  const { data: later, error: laterErr } = await service
    .from('job_order_materials')
    .select('id')
    .eq('job_order_id', jobOrderId)
    .not('source_job_order_id', 'is', null)
    .limit(1)
  return !laterErr && (later ?? []).length > 0
}

// ─── Print JO — vendor address ───────────────────────────────────────────────

/**
 * The vendor's fixed workshop address as printed text: its default active saved address, else the
 * Vendor Master address. Read-only. Returns null when the vendor has none.
 */
export async function getVendorAddressText(service: any, vendorId: string | null | undefined): Promise<string | null> {
  if (!vendorId) return null
  const clean = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : '')

  const { data: addrRows, error } = await service
    .from('supplier_vendor_addresses')
    .select('address_line1, address_line2, city, state, pincode')
    .eq('supplier_id', vendorId)
    .eq('status', 'active')
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: true })
    .limit(1)
  const a = !error && Array.isArray(addrRows) ? addrRows[0] : null
  if (a) {
    const street = [clean(a.address_line1), clean(a.address_line2)].filter(Boolean).join(', ')
    const area = [clean(a.city), clean(a.state), clean(a.pincode)].filter(Boolean).join(', ')
    const text = [street, area].filter(Boolean).join('\n')
    if (text) return text
  }

  const { data: master } = await service.from('supplier_vendor_master').select('address').eq('id', vendorId).maybeSingle()
  return clean(master?.address) || null
}

/**
 * Keeps the vendor address a JO was sent with. Called once after a successful Release & Send; an already
 * saved address is never overwritten. Needs script 183; without it (or on any failure) nothing is changed.
 */
export async function snapshotVendorAddress(service: any, joId: string): Promise<void> {
  const { data, error } = await service.from('job_orders').select('vendor_id, vendor_address').eq('id', joId).maybeSingle()
  if (error || !data || data.vendor_address) return
  const text = await getVendorAddressText(service, data.vendor_id)
  if (!text) return
  await service.from('job_orders').update({ vendor_address: text }).eq('id', joId)
}
