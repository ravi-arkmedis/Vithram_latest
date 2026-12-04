import { createClient as createServiceClient, type SupabaseClient } from '@supabase/supabase-js'

export function getPoServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

export const DIRECT_SOURCE = 'Direct/Manual Purchase'
export const SHORTAGE_SOURCE = 'Customer Shortage'
export const REPLENISHMENT_SOURCE = 'Stock Replenishment'
export const PO_SOURCE_TYPES = [DIRECT_SOURCE, SHORTAGE_SOURCE, REPLENISHMENT_SOURCE]

/** Statuses from which an amendment draft may be started. */
export const AMENDABLE_STATUSES = ['Released', 'Partially Received']

/** Columns that the purchase order form edits. Everything else on the row is system-managed. */
const LINK_KEYS = [
  'inventory_item_id', 'work_order_id', 'wo_number',
  'routing_operation_id', 'operation_no', 'operation_name',
] as const

/** Cleans the Extra Charges rows and recomputes each row's GST and tax-inclusive total. */
export function normalizeExtraCharges(value: unknown) {
  if (!Array.isArray(value)) return []
  return value
    .filter((r) => r && typeof r === 'object')
    .map((r: any) => {
      const amount = Math.max(0, Number(r.amount) || 0)
      const gstPct = Math.max(0, Number(r.gst_pct) || 0)
      const gstAmount = (amount * gstPct) / 100
      return {
        id: typeof r.id === 'string' && r.id ? r.id : crypto.randomUUID(),
        name: typeof r.name === 'string' ? r.name.trim() : '',
        amount,
        gst_pct: gstPct,
        gst_amount: gstAmount,
        total: amount + gstAmount,
      }
    })
}

/**
 * Maps a form payload to purchase_orders columns. Mirrors the mapping the POST handler
 * always used. For updates, link columns the form never sends are left untouched.
 */
export function buildPoContent(body: Record<string, any>, isUpdate = false) {
  const sourceType: string = body.source_type || DIRECT_SOURCE
  const isDirect = sourceType === DIRECT_SOURCE
  const reason = typeof body.purchase_reason === 'string' ? body.purchase_reason.trim() : ''

  const content: Record<string, any> = {
    po_date:  body.po_date  || new Date().toISOString().split('T')[0],
    priority: body.priority || 'Medium',

    source_type: sourceType,
    order_id: body.order_id || null,
    customer_order_no: body.customer_order_no ?? null,
    customer_name: body.customer_name ?? null,
    bom_line_no: body.bom_line_no ?? null,
    selected_shortage_need_ids: sourceType === SHORTAGE_SOURCE && Array.isArray(body.selected_shortage_need_ids) ? body.selected_shortage_need_ids : [],
    stock_need_id: sourceType === REPLENISHMENT_SOURCE ? (body.stock_need_id || null) : null,
    reference_no: isDirect ? (body.reference_no ?? null) : null,
    purchase_reason: isDirect && reason ? reason : null,

    work_order_id:        body.work_order_id        || null,
    wo_number:            body.wo_number            || null,
    routing_operation_id: body.routing_operation_id || null,
    operation_no:         body.operation_no         || null,
    operation_name:       body.operation_name       || null,

    component_code: body.component_code ?? null,
    component_name: body.component_name ?? null,
    item_category:  body.item_category ?? null,
    uom:            body.uom ?? null,
    inventory_item_id: body.inventory_item_id || null,
    required_qty:  Number(body.required_qty)  || 0,
    available_qty: Number(body.available_qty) || 0,
    shortage_qty:  Number(body.shortage_qty)  || 0,
    po_qty:        Number(body.po_qty)        || 0,

    supplier_id: body.supplier_id || null,
    supplier_address_id: body.supplier_address_id || null,
    supplier_address:
      body.supplier_address && typeof body.supplier_address === 'object' ? body.supplier_address : null,
    supplier_code: body.supplier_code ?? null,
    supplier_name: body.supplier_name ?? null,
    supplier_type: body.supplier_type ?? null,
    contact_person: body.contact_person ?? null,
    phone: body.phone ?? null,
    email: body.email ?? null,
    gst_no: body.gst_no ?? null,

    line_items: Array.isArray(body.line_items) ? body.line_items : [],

    // Purchase orders are INR only; freight / other charges now live in extra_charges.
    currency:        'INR',
    exchange_rate:   1,
    basic_amount:    Number(body.basic_amount)   || 0,
    tax_amount:      Number(body.tax_amount)     || 0,
    freight:         0,
    other_charges:   0,
    extra_charges:   normalizeExtraCharges(body.extra_charges),
    total_po_amount: Number(body.total_po_amount) || 0,

    expected_delivery_date: body.expected_delivery_date || null,
    delivery_location: body.delivery_location ?? null,
    incoterms: body.incoterms ?? null,
    freight_terms: body.freight_terms ?? null,
    payment_terms: body.payment_terms ?? null,
    payment_mode: body.payment_mode ?? null,
    advance_payment_pct: Number(body.advance_payment_pct) || 0,
    advance_amount:      Number(body.advance_amount)      || 0,
    remark: body.remark ?? null,

    terms_conditions: body.terms_conditions ?? null,
    attachments: Array.isArray(body.attachments) ? body.attachments : [],

    pending_qty: Number(body.po_qty) || 0,
  }

  // Only written once a valid choice exists, so saving a Draft without it never touches the column.
  if (isSupplyType(body.supply_type)) content.supply_type = body.supply_type

  if (isUpdate) {
    for (const key of LINK_KEYS) if (!(key in body)) delete content[key]
  }
  return content
}

export const SUPPLY_TYPES = ['Within State', 'Interstate'] as const

export function isSupplyType(value: unknown): value is (typeof SUPPLY_TYPES)[number] {
  return typeof value === 'string' && (SUPPLY_TYPES as readonly string[]).includes(value)
}

export function isValidSourceType(value: unknown) {
  return typeof value === 'string' && PO_SOURCE_TYPES.includes(value)
}

/**
 * Rules that must hold before a PO (or amendment) can be released.
 * `enforceSupplier` is switched off only for legacy "Planned" POs, which pre-date the
 * Supplier Master selection and cannot be edited to add one.
 */
export function validateForRelease(po: Record<string, any>, enforceSupplier = true): string | null {
  if (!po.po_date) return 'PO Date is required before release.'
  if (po.source_type === DIRECT_SOURCE && !String(po.purchase_reason ?? '').trim()) {
    return 'Purchase Reason is required before releasing a Direct/Manual Purchase PO.'
  }
  if (enforceSupplier && !po.supplier_id) {
    return 'Select a supplier from Supplier Master before releasing the PO.'
  }
  // Legacy "Planned" POs cannot be edited, so they are exempt like the supplier rule.
  if (enforceSupplier && !isSupplyType(po.supply_type)) {
    return 'Select a Supply Type (Within State or Interstate) before releasing the PO.'
  }
  if (Array.isArray(po.extra_charges)) {
    for (const [i, ch] of po.extra_charges.entries()) {
      const amount = Number(ch?.amount) || 0
      const gstPct = Number(ch?.gst_pct) || 0
      if (amount > 0 && !String(ch?.name ?? '').trim()) return `Extra Charge ${i + 1}: enter a Charge Name.`
      if (gstPct < 0 || gstPct > 100) return `Extra Charge ${i + 1}: GST % must be between 0 and 100.`
    }
  }
  return null
}

/** Inventory Master item types that may be purchased on a manual PO. */
export const ELIGIBLE_PO_ITEM_TYPES = [
  'Raw Material',
  'Bought-Out Component',
  'Consumable',
  'Packing Material',
]

/**
 * Checks the PO's item rows against the Inventory Master. Always rejects duplicate items and
 * items that are not an eligible purchase type; with `forRelease` it also requires every row to
 * be complete and at least one row to exist. Only applied to Direct/Manual Purchase POs.
 */
export async function validateManualItems(
  service: SupabaseClient,
  po: Record<string, any>,
  forRelease: boolean,
): Promise<string | null> {
  if (po.source_type !== DIRECT_SOURCE) return null

  const lines: any[] = Array.isArray(po.line_items) ? po.line_items : []
  const filled = lines.filter((l) => String(l?.item_code ?? '').trim())

  if (forRelease) {
    if (lines.length === 0) return 'Add at least one item before releasing the PO.'
    for (const [i, l] of lines.entries()) {
      const code = String(l?.item_code ?? '').trim()
      if (!code) return `Row ${i + 1}: select an item.`
      if (!(Number(l.po_qty) > 0)) return `Row ${i + 1} (${code}): PO Qty must be greater than 0.`
      if (!(Number(l.rate) > 0)) return `Row ${i + 1} (${code}): enter a Rate.`
    }
  }

  const seen = new Set<string>()
  for (const l of filled) {
    const key = norm(l.item_code)
    if (seen.has(key)) return `Item "${String(l.item_code).trim()}" is added more than once. Update the existing row instead.`
    seen.add(key)
  }
  if (filled.length === 0) return null

  const { data, error } = await service
    .from('inventory_items')
    .select('item_code, status, inventory_item_types ( name )')
    .in('item_code', filled.map((l) => String(l.item_code).trim()))
  if (error) throw new Error(error.message)

  const typeByCode = new Map<string, string | null>()
  for (const row of (data ?? []) as any[]) {
    const t = Array.isArray(row.inventory_item_types) ? row.inventory_item_types[0] : row.inventory_item_types
    typeByCode.set(norm(row.item_code), row.status === 'inactive' ? null : (t?.name ?? null))
  }
  for (const l of filled) {
    const type = typeByCode.get(norm(l.item_code))
    if (!type || !ELIGIBLE_PO_ITEM_TYPES.includes(type)) {
      return `Item "${String(l.item_code).trim()}" is not an eligible purchase item (allowed: ${ELIGIBLE_PO_ITEM_TYPES.join(', ')}).`
    }
  }
  return null
}

const norm = (code: unknown) => String(code ?? '').trim().toLowerCase()

/** Ordered quantity per item code, taken from the PO's line items plus any header-only component. */
export function orderedQtyByItem(po: Record<string, any>): Record<string, number> {
  const result: Record<string, number> = {}
  const lines: any[] = Array.isArray(po.line_items) ? po.line_items : []
  for (const line of lines) {
    const key = norm(line.item_code)
    if (!key) continue
    result[key] = (result[key] ?? 0) + (Number(line.po_qty) || 0)
  }
  const headerKey = norm(po.component_code)
  if (headerKey && !(headerKey in result)) result[headerKey] = Number(po.po_qty) || 0
  return result
}

/** Physically received quantity per item code across every non-draft GRN posted against this PO. */
export async function getReceivedQtyByItem(
  service: SupabaseClient,
  poId: string,
): Promise<Record<string, number>> {
  const { data: grns, error } = await service
    .from('grn')
    .select('id, status, component_code, received_qty')
    .eq('source_type', 'PO')
    .eq('source_id', poId)
  if (error) throw new Error(error.message)

  const active = (grns ?? []).filter((g: any) => g.status !== 'Draft')
  if (active.length === 0) return {}

  const { data: lines, error: linesErr } = await service
    .from('grn_line_items')
    .select('grn_id, item_code, received_qty')
    .in('grn_id', active.map((g: any) => g.id))
  if (linesErr) throw new Error(linesErr.message)

  const linesByGrn = new Map<string, any[]>()
  for (const l of lines ?? []) {
    const list = linesByGrn.get(l.grn_id) ?? []
    list.push(l)
    linesByGrn.set(l.grn_id, list)
  }

  const received: Record<string, number> = {}
  for (const g of active) {
    const grnLines = linesByGrn.get(g.id)
    if (grnLines && grnLines.length > 0) {
      for (const l of grnLines) {
        const key = norm(l.item_code)
        if (!key) continue
        received[key] = (received[key] ?? 0) + (Number(l.received_qty) || 0)
      }
    } else {
      const key = norm(g.component_code)
      if (key) received[key] = (received[key] ?? 0) + (Number(g.received_qty) || 0)
    }
  }
  return received
}

/** Blocks an amendment that removes a received line or orders less than already received. */
export async function validateAmendmentAgainstReceipts(
  service: SupabaseClient,
  poId: string,
  content: Record<string, any>,
): Promise<string | null> {
  const received = await getReceivedQtyByItem(service, poId)
  const ordered = orderedQtyByItem(content)

  for (const [key, receivedQty] of Object.entries(received)) {
    if (receivedQty <= 0) continue
    if (!(key in ordered)) {
      return `Item "${key.toUpperCase()}" already has ${receivedQty} received and cannot be removed from the PO.`
    }
    if (ordered[key] < receivedQty) {
      return `Ordered quantity for "${key.toUpperCase()}" (${ordered[key]}) cannot be below the already received quantity (${receivedQty}).`
    }
  }
  return null
}
