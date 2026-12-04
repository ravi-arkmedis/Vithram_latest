import type { SupabaseClient } from '@supabase/supabase-js'

export const normCode = (v: unknown) => String(v ?? '').trim().toLowerCase()

// Count-type UOMs (Inventory Master: Numbers, Box, Set, Pieces, Roll) only accept whole quantities.
// Every other UOM (Kg, Ltr, Mtr ...) accepts up to 3 decimals, matching numeric(14,3) in the database.
const WHOLE_NUMBER_UOMS = new Set([
  'numbers', 'nos', 'no', 'number',
  'pieces', 'pcs', 'pc', 'piece',
  'box', 'boxes',
  'set', 'sets',
  'roll', 'rolls',
  'pair', 'pairs',
  'each', 'ea', 'unit', 'units',
])

export function isWholeNumberUom(...uoms: (string | null | undefined)[]): boolean {
  return uoms.some((u) => WHOLE_NUMBER_UOMS.has(normCode(u)))
}

/** Parses a quantity typed by Stores. Blank means "not received" and returns 0. */
export function parseReceivedQty(raw: unknown): number {
  if (raw === null || raw === undefined) return 0
  if (typeof raw === 'string' && raw.trim() === '') return 0
  return typeof raw === 'number' ? raw : Number(String(raw).trim())
}

/** Returns an error message for an invalid received quantity, or null. Zero / blank is valid (not received). */
export function validateReceivedQty(raw: unknown, wholeNumberOnly: boolean, label: string): string | null {
  const n = parseReceivedQty(raw)
  if (!Number.isFinite(n)) return `${label}: Received Qty must be a number.`
  if (n < 0) return `${label}: Received Qty cannot be negative.`
  if (wholeNumberOnly && !Number.isInteger(n)) return `${label}: Received Qty must be a whole number for this UOM.`
  if (Number(n.toFixed(3)) !== n) return `${label}: Received Qty allows at most 3 decimal places.`
  return null
}

export interface PoItemLine {
  key: string
  po_source_claim_id?: string | null
  source_label?: string
  item_code: string
  item_name: string
  uom: string
  po_qty: number
  qc_required: boolean | null
  whole_number_only: boolean
  /** Total of the GRNs created before this one (Drafts, this GRN and later GRNs excluded). */
  previously_received: number
  /** Current outstanding PO balance: PO Qty minus every created GRN, this one included. */
  remaining: number
  /** Most this GRN may receive: PO Qty minus every OTHER created GRN. Used only to limit entry. */
  max_receivable: number
}

interface PoItemBase {
  key: string
  item_code: string
  item_name: string
  uom: string
  po_qty: number
}

// Mirrors orderedQtyByItem() in lib/purchase-orders.ts: PO line items, plus the header component when
// it is not already one of the lines. A line without an item code falls back to its description.
export function collectPoItems(po: Record<string, any>): PoItemBase[] {
  const byKey = new Map<string, PoItemBase>()
  const lines: any[] = Array.isArray(po.line_items) ? po.line_items : []
  for (const l of lines) {
    const code = String(l?.item_code ?? '').trim() || String(l?.item_description ?? '').trim()
    const key = normCode(code)
    if (!key) continue
    const qty = Number(l?.po_qty) || 0
    const existing = byKey.get(key)
    if (existing) {
      existing.po_qty += qty
    } else {
      byKey.set(key, {
        key,
        item_code: code,
        item_name: String(l?.item_description ?? '').trim() || code,
        uom: String(l?.uom ?? '').trim(),
        po_qty: qty,
      })
    }
  }
  const headerKey = normCode(po.component_code)
  if (headerKey && !byKey.has(headerKey)) {
    byKey.set(headerKey, {
      key: headerKey,
      item_code: String(po.component_code).trim(),
      item_name: String(po.component_name ?? '').trim() || String(po.component_code).trim(),
      uom: String(po.uom ?? '').trim(),
      po_qty: Number(po.po_qty) || 0,
    })
  }
  return Array.from(byKey.values())
}

export interface PoReceiptTotals {
  /** Per item: total of created GRNs that were created before the given GRN. */
  earlier: Record<string, number>
  /** Per item: total of every created GRN except the given one. */
  others: Record<string, number>
  /** Per item: total of every created GRN, the given one included. */
  all: Record<string, number>
}

const addQty = (target: Record<string, number>, key: string, qty: number) => {
  if (key) target[key] = Number(((target[key] ?? 0) + qty).toFixed(3))
}

/**
 * Received quantities per item for one PO, from created (non-Draft) GRNs only.
 * Quantities come from the saved GRN lines, so a valid amendment is picked up automatically.
 * "Earlier" is decided by the order GRNs were created (grn.receipt_seq, else created_at) -
 * never by the editable GRN Date. A Draft, or a GRN not yet created, sees every created GRN as earlier.
 */
export async function getPoReceiptTotals(
  service: SupabaseClient,
  poId: string,
  currentGrnId?: string | null,
): Promise<PoReceiptTotals> {
  const cols = 'id, status, component_code, received_qty, created_at'
  let res: { data: any[] | null; error: { message: string } | null } = await service
    .from('grn')
    .select(`${cols}, receipt_seq`)
    .eq('source_type', 'PO')
    .eq('source_id', poId)
  if (res.error && /receipt_seq/i.test(res.error.message)) {
    // scripts/133_grn_receipt_sequence.sql has not been run yet: order by created_at instead.
    res = await service.from('grn').select(cols).eq('source_type', 'PO').eq('source_id', poId)
  }
  if (res.error) throw new Error(res.error.message)

  const created = (res.data ?? []).filter((g: any) => g.status !== 'Draft')
  const totals: PoReceiptTotals = { earlier: {}, others: {}, all: {} }
  if (created.length === 0) return totals

  const { data: lines, error: linesErr } = await service
    .from('grn_line_items')
    .select('grn_id, item_code, received_qty')
    .in('grn_id', created.map((g: any) => g.id))
  if (linesErr) throw new Error(linesErr.message)

  const linesByGrn = new Map<string, any[]>()
  for (const l of lines ?? []) {
    const list = linesByGrn.get(l.grn_id) ?? []
    list.push(l)
    linesByGrn.set(l.grn_id, list)
  }

  const useSeq = created.every((g: any) => g.receipt_seq !== null && g.receipt_seq !== undefined)
  const createdBefore = (a: any, b: any) => {
    if (useSeq) return Number(a.receipt_seq) < Number(b.receipt_seq)
    const ta = new Date(a.created_at).getTime()
    const tb = new Date(b.created_at).getTime()
    return ta !== tb ? ta < tb : String(a.id) < String(b.id)
  }
  const current = currentGrnId ? created.find((g: any) => g.id === currentGrnId) : undefined

  for (const g of created as any[]) {
    const grnLines = linesByGrn.get(g.id)
    const qtys: [string, number][] =
      grnLines && grnLines.length > 0
        ? grnLines.map((l) => [normCode(l.item_code), Number(l.received_qty) || 0])
        : [[normCode(g.component_code), Number(g.received_qty) || 0]]

    const isCurrent = g.id === currentGrnId
    const isEarlier = !isCurrent && (!current || createdBefore(g, current))
    for (const [key, qty] of qtys) {
      addQty(totals.all, key, qty)
      if (!isCurrent) addQty(totals.others, key, qty)
      if (isEarlier) addQty(totals.earlier, key, qty)
    }
  }
  return totals
}

/** Quantity already received per item on every non-draft GRN of the PO, optionally ignoring one GRN. */
export async function getPreviouslyReceived(
  service: SupabaseClient,
  poId: string,
  excludeGrnId?: string | null,
): Promise<Record<string, number>> {
  return (await getPoReceiptTotals(service, poId, excludeGrnId)).others
}

const IST_TIME_ZONE = 'Asia/Kolkata'

/** Today's date (YYYY-MM-DD) in the business time zone, so server and screen agree on "today". */
export function grnToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

/** GRN Date may be today or earlier (late entry of a past receipt); never a future date. */
export function validateGrnDate(raw: unknown): string | null {
  const s = String(raw ?? '').trim()
  if (!s) return 'GRN Date is required.'
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00Z`) : null
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== s) {
    return 'GRN Date must be a valid date.'
  }
  if (s > grnToday()) return 'GRN Date cannot be a future date.'
  return null
}

/**
 * The legacy GRN transaction persists one row per Item Code. A source-linked
 * Purchase Order may have multiple independent claims for that same Item.
 * Until the GRN transaction persists one row per claim, receiving it through
 * the legacy form would destroy source identity. Block these receipts before
 * either Draft or Create, rather than misattribute or aggregate them.
 */
export interface PoReceiptSourceSafety {
  safe: boolean
  error: string | null
  conflicting_item_codes: string[]
}

export async function checkPoReceiptSourceSafety(
  service: SupabaseClient,
  po: Record<string, any>,
): Promise<PoReceiptSourceSafety> {
  const sourceType = String(po.source_type ?? '').trim()
  if (sourceType !== 'Customer Shortage' && sourceType !== 'Stock Replenishment') {
    return { safe: true, error: null, conflicting_item_codes: [] }
  }
  const { data: claims, error: claimsError } = await service
    .from('purchase_order_source_claims')
    .select('id,inventory_item_id,quantity')
    .eq('po_id', po.id)
  if (claimsError) {
    return { safe: false, error: `Could not verify exact PO source claims: ${claimsError.message}`, conflicting_item_codes: [] }
  }
  if (!claims?.length) {
    return { safe: false, error: 'This source-linked PO has no released source claims. Release the PO correctly before creating a GRN.', conflicting_item_codes: [] }
  }
  // Exact source-claim-aware GRN rows are enabled by migration 223.
  // Each saved claim has its own row and its own receipt limit even for the same Item.
  return { safe: true, error: null, conflicting_item_codes: [] }

}

export async function loadPoReceiptContext(
  service: SupabaseClient,
  poId: string,
  excludeGrnId?: string | null,
): Promise<{ po: Record<string, any>; items: PoItemLine[] } | null> {
  const { data: po, error } = await service.from('purchase_orders').select('*').eq('id', poId).maybeSingle()
  if (error) throw new Error(error.message)
  if (!po) return null

  const base = collectPoItems(po)
  const totals = await getPoReceiptTotals(service, poId, excludeGrnId)

  const masterByKey = new Map<string, { qc_required: boolean | null; uoms: string[] }>()
  if (base.length > 0) {
    const { data: master, error: masterErr } = await service
      .from('inventory_items')
      .select('item_code, qc_required, inventory_uoms ( name, abbreviation )')
      .in('item_code', base.map((b) => b.item_code))
    if (masterErr) throw new Error(masterErr.message)
    for (const row of (master ?? []) as any[]) {
      const u = Array.isArray(row.inventory_uoms) ? row.inventory_uoms[0] : row.inventory_uoms
      masterByKey.set(normCode(row.item_code), {
        qc_required: typeof row.qc_required === 'boolean' ? row.qc_required : null,
        uoms: [u?.name, u?.abbreviation].filter(Boolean) as string[],
      })
    }
  }

  // Source-linked Purchase Orders must stay at *need* granularity, not Item Code.
  // A single PO can contain two claims for exactly the same Inventory Item.
  if (['Customer Shortage', 'Stock Replenishment'].includes(String(po.source_type ?? ''))) {
    const { data: claims, error: claimError } = await service.from('purchase_order_source_claims')
      .select('id, inventory_item_id, quantity, shortage_need_id, stock_need_id')
      .eq('po_id', poId).order('created_at')
    if (claimError) throw new Error(claimError.message)
    if (!claims?.length) throw new Error('This Purchase Order has no saved released source claims.')
    const { data: masters, error: masterError } = await service.from('inventory_items')
      .select('id, item_code, item_name, qc_required, inventory_uoms(name, abbreviation)')
      .in('id', [...new Set(claims.map(c => c.inventory_item_id))])
    if (masterError) throw new Error(masterError.message)
    const masterMap = new Map((masters ?? []).map(i => [i.id, i]))
    const { data: receipts, error: receiptsErr } = await service.from('grn_line_items')
      .select('grn_id, po_source_claim_id, received_qty').in('po_source_claim_id', claims.map(c => c.id))
    if (receiptsErr) throw new Error(receiptsErr.message)
    const ids = [...new Set((receipts ?? []).map(r => r.grn_id))]
    let headers: {id:string,status:string,created_at:string}[] = []
    if (ids.length) {
      const { data: grns, error: grnErr } = await service.from('grn').select('id,status,created_at')
        .in('id', ids)
      if (grnErr) throw new Error(grnErr.message)
      headers = grns ?? []
    }
    const headerMap = new Map(headers.map(g => [g.id, g]))
    return { po, items: claims.map(c => {
      const m: any = masterMap.get(c.inventory_item_id)
      if (!m) throw new Error(`Purchase source ${c.id} has no Inventory Item.`)
      const u = Array.isArray(m.inventory_uoms) ? m.inventory_uoms[0] : m.inventory_uoms
      const code = String(m.item_code || '')
      const all = (receipts ?? []).filter(r => r.po_source_claim_id === c.id && headerMap.get(r.grn_id)?.status !== 'Draft')
      const total = all.reduce((n,r) => n+Number(r.received_qty || 0),0)
      const other = all.filter(r => r.grn_id !== excludeGrnId).reduce((n,r) => n+Number(r.received_qty || 0),0)
      const previously = other
      return {
        key: c.id, po_source_claim_id: c.id,
        source_label: c.shortage_need_id ? `OC need ${c.shortage_need_id.slice(0,8)}` : `Stock need ${String(c.stock_need_id).slice(0,8)}`,
        item_code: code, item_name: String(m.item_name || code),
        uom: String(u?.abbreviation || u?.name || ''),
        po_qty: Number(c.quantity), qc_required: m.qc_required ?? null,
        whole_number_only: isWholeNumberUom(u?.abbreviation, u?.name),
        previously_received: previously,
        remaining: Math.max(0, Number((Number(c.quantity)-total).toFixed(3))),
        max_receivable: Math.max(0, Number((Number(c.quantity)-other).toFixed(3))),
      }
    }) }
  }

  const items: PoItemLine[] = base.map((b) => {
    const master = masterByKey.get(b.key)
    const previously = totals.earlier[b.key] ?? 0
    const everything = totals.all[b.key] ?? 0
    const others = totals.others[b.key] ?? 0
    return {
      key: b.key,
      item_code: b.item_code,
      item_name: b.item_name,
      uom: b.uom || master?.uoms[1] || master?.uoms[0] || '',
      po_qty: b.po_qty,
      qc_required: master?.qc_required ?? null,
      whole_number_only: isWholeNumberUom(b.uom, ...(master?.uoms ?? [])),
      previously_received: previously,
      remaining: Math.max(0, Number((b.po_qty - everything).toFixed(3))),
      max_receivable: Math.max(0, Number((b.po_qty - others).toFixed(3))),
    }
  })
  return { po, items }
}

export interface ReceiptInput {
  action: 'draft' | 'create' | 'amend'
  grnId?: string | null
  poId: string
  header: Record<string, any>
  lines: { item_code?: string; po_source_claim_id?: string | null; received_qty?: unknown }[]
  reason?: string
  requestKey?: string | null
  expectedVersion?: number | null
}

export type ReceiptResult =
  | { ok: true; id: string }
  | { ok: false; status: number; error: string; missing?: string[] }

const REQUIRED_DELIVERY_FIELDS: { key: string; label: string }[] = [
  { key: 'invoice_number', label: 'Invoice Number' },
  { key: 'invoice_date', label: 'Invoice Date' },
  { key: 'vehicle_no', label: 'Vehicle No.' },
]

const RECEIVABLE_PO_STATUSES = ['Released', 'Partially Received']

const text = (v: unknown) => {
  const s = String(v ?? '').trim()
  return s === '' ? null : s
}

/**
 * Validates the submitted item quantities against the PO (server-side, from the PO and Item Master -
 * never from client-supplied names or flags) and saves through the atomic grn_save_receipt() function,
 * which re-checks the remaining balance while holding a lock on the PO.
 */
export async function saveGrnReceipt(
  service: SupabaseClient,
  user: { id: string; email?: string | null },
  input: ReceiptInput,
): Promise<ReceiptResult> {
  const { action } = input
  if (!['draft', 'create', 'amend'].includes(action)) return { ok: false, status: 400, error: 'Invalid action.' }
  if (!input.poId) return { ok: false, status: 400, error: 'Select the Purchase Order this delivery is against.' }
  if (action === 'amend' && !input.grnId) return { ok: false, status: 400, error: 'GRN id is required.' }
  if (action === 'amend' && !String(input.reason ?? '').trim()) {
    return { ok: false, status: 400, error: 'Reason for Amendment is required.' }
  }

  const header = input.header ?? {}
  const dateError = validateGrnDate(header.grn_date)
  if (dateError) return { ok: false, status: 400, error: dateError }

  if (action === 'create' || action === 'amend') {
    const gaps = REQUIRED_DELIVERY_FIELDS.filter((f) => !String(header[f.key] ?? '').trim())
    if (gaps.length > 0) {
      return {
        ok: false,
        status: 400,
        error: `Required before creating the GRN: ${gaps.map((g) => g.label).join(', ')}.`,
        missing: gaps.map((g) => g.key),
      }
    }
  }

  const ctx = await loadPoReceiptContext(service, input.poId, input.grnId)
  if (!ctx) return { ok: false, status: 404, error: 'Purchase Order not found.' }
  if (action !== 'amend' && !RECEIVABLE_PO_STATUSES.includes(String(ctx.po.status))) {
    return { ok: false, status: 400, error: `Purchase Order ${ctx.po.po_number} is ${ctx.po.status} and cannot be received against.` }
  }

  // Fail before creating or amending any GRN when receipt source attribution
  // would be ambiguous in the current Item-aggregating GRN save RPC.
  const sourceSafety = await checkPoReceiptSourceSafety(service, ctx.po)
  if (!sourceSafety.safe) return { ok: false, status: 409, error: sourceSafety.error ?? 'PO receipt source cannot be verified.' }

  const itemByKey = new Map(ctx.items.map((i) => [i.key, i]))
  const seen = new Set<string>()
  const lines: Record<string, unknown>[] = []
  let positiveCount = 0

  for (const raw of input.lines ?? []) {
    const key = raw?.po_source_claim_id || normCode(raw?.item_code)
    if (!key) continue
    const item = itemByKey.get(key)
    if (!item) return { ok: false, status: 400, error: `Item "${String(raw.item_code)}" is not part of the selected Purchase Order.` }
    if (seen.has(key)) return { ok: false, status: 400, error: `Item "${item.item_code}" appears more than once.` }
    seen.add(key)

    const qtyError = validateReceivedQty(raw.received_qty, item.whole_number_only, item.item_code)
    if (qtyError) return { ok: false, status: 400, error: qtyError }

    const qty = parseReceivedQty(raw.received_qty)
    if (qty <= 0) continue
    positiveCount++
    if (action !== 'draft' && qty > item.max_receivable) {
      return {
        ok: false,
        status: 400,
        error: `${item.item_code}: Received Qty (${qty}) is above the remaining quantity (${item.max_receivable}).`,
      }
    }
    lines.push({
      po_source_claim_id: item.po_source_claim_id ?? null,
      item_code: item.item_code,
      item_name: item.item_name,
      uom: item.uom,
      ordered_qty: item.po_qty,
      received_qty: qty,
      qc_required: item.qc_required,
    })
  }

  if (action !== 'draft' && positiveCount === 0) {
    return { ok: false, status: 400, error: 'Enter a Received Qty greater than zero for at least one item.' }
  }

  const totalReceived = lines.reduce((sum, l) => sum + (l.received_qty as number), 0)
  const totalOrdered = ctx.items.reduce((sum, i) => sum + i.po_qty, 0)
  const single = lines.length === 1 ? (lines[0] as any) : null

  // Header summary kept for the list, QC screen and reports. A multi-item GRN has no single component
  // code, so accepting it never posts a wrong item to stock.
  const summary = {
    component_code: single ? single.item_code : null,
    component_name: single
      ? single.item_name
      : lines.length > 1
        ? `${(lines[0] as any).item_name} (+${lines.length - 1} more)`
        : null,
    uom: single ? single.uom : null,
    po_jo_qty: totalOrdered,
    received_qty: Number(totalReceived.toFixed(3)),
  }

  const { data: profile } = await service.from('profiles').select('name').eq('id', user.id).maybeSingle()
  const userName = profile?.name || user.email || null

  // Destination is no longer entered on the form: a saved receipt keeps the value it already has.
  let destination = 'Stores'
  if (input.grnId) {
    const { data: existing } = await service.from('grn').select('destination').eq('id', input.grnId).maybeSingle()
    destination = text(existing?.destination) ?? 'Stores'
  }

  const { data, error } = await service.rpc('grn_save_receipt', {
    p_action: action,
    p_grn_id: input.grnId ?? null,
    p_po_id: input.poId,
    p_header: {
      grn_date: header.grn_date,
      source_reference_no: ctx.po.po_number,
      supplier_code: ctx.po.supplier_code ?? null,
      supplier_name: ctx.po.supplier_name ?? null,
      invoice_number: text(header.invoice_number),
      invoice_date: text(header.invoice_date),
      invoice_amount: text(header.invoice_amount),
      vehicle_no: text(header.vehicle_no),
      dc_number: text(header.dc_number),
      destination,
      remarks: text(header.remarks),
      ...summary,
    },
    p_lines: lines,
    p_user_id: user.id,
    p_user_name: userName,
    p_reason: input.reason ?? null,
    p_request_key: input.requestKey ?? null,
    p_expected_version: input.expectedVersion ?? null,
  })

  if (error) {
    const missingFn = /grn_save_receipt|could not find the function/i.test(error.message)
    return {
      ok: false,
      status: missingFn ? 500 : 409,
      error: missingFn
        ? 'GRN database update is pending: run scripts/120_grn_item_lines_and_amendments.sql in Supabase first.'
        : error.message,
    }
  }
  return { ok: true, id: data as string }
}
