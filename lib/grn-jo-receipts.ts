import type { SupabaseClient } from '@supabase/supabase-js'
import {
  normCode,
  isWholeNumberUom,
  parseReceivedQty,
  validateReceivedQty,
  validateGrnDate,
  type PoItemLine,
} from '@/lib/grn-receipts'

const IST_TIME_ZONE = 'Asia/Kolkata'

const istDate = (iso: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: IST_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date(iso))

const clean = (v: unknown) => {
  const s = String(v ?? '').trim()
  return s === '' ? null : s
}

const round3 = (n: number) => Number(n.toFixed(3))

const CHUNK = 100
const PAGE = 1000

/** Reads every row matching `column IN ids`, in chunks, so no list is cut off by URL length or the row limit. */
async function selectIn(
  service: SupabaseClient,
  table: string,
  columns: string,
  column: string,
  ids: string[],
  extra?: (q: any) => any,
): Promise<any[]> {
  const out: any[] = []
  for (let i = 0; i < ids.length; i += CHUNK) {
    const part = ids.slice(i, i + CHUNK)
    for (let from = 0; ; from += PAGE) {
      let q: any = service.from(table).select(columns).in(column, part)
      if (extra) q = extra(q)
      const { data, error } = await q.range(from, from + PAGE - 1)
      if (error) throw new Error(error.message)
      out.push(...(data ?? []))
      if (!data || data.length < PAGE) break
    }
  }
  return out
}

/** Normalises a saved rework (/RW) sending to the shape of an original sending entry. */
function rwAsEntry(rw: Record<string, any>): Record<string, any> {
  return {
    id: rw.id,
    job_order_id: rw.job_order_id,
    work_order_id: rw.work_order_id,
    work_order_operation_id: rw.work_order_operation_id,
    vendor_id: rw.vendor_id,
    qty: rw.sent_qty,
    sent_date: rw.sent_date,
    __kind: 'RW',
    rework_reference: rw.rework_reference,
  }
}

/** One actual sending of goods to a vendor, with the quantity still due back. */
export interface JoSendingContext {
  sending_id: string
  /** ORIGINAL = the Job Order's own sending. RW = a saved rework sending under the same Job Order. */
  kind: 'ORIGINAL' | 'RW'
  rework_reference: string | null
  jo_id: string
  jo_number: string
  wo_id: string | null
  wo_number: string | null
  wo_status: string | null
  process: string | null
  vendor_name: string | null
  vendor_code: string | null
  sent_date: string
  sent_qty: number
  returned_qty: number
  due_qty: number
  component_code: string | null
  component_name: string | null
  uom: string | null
  /** Non-null when a link of the saved sending is missing or inconsistent. Such a sending cannot be received. */
  link_error: string | null
}

export interface JoSendingLoad {
  context: JoSendingContext
  items: PoItemLine[]
}

interface MatchedGrn {
  id: string
  created_at: string
  receipt_seq?: number | string | null
  qty: number
}

/**
 * Builds the context of each sending from the saved sending, its Job Order, Work Order and route operation.
 * Nothing is taken from a typed or displayed value.
 */
export async function loadJoSendings(
  service: SupabaseClient,
  entries: Record<string, any>[],
  excludeGrnId?: string | null,
): Promise<JoSendingLoad[]> {
  if (entries.length === 0) return []
  const uniq = (xs: (string | null | undefined)[]) => Array.from(new Set(xs.filter(Boolean) as string[]))

  const joIds = uniq(entries.map((e) => e.job_order_id))
  const woIds = uniq(entries.map((e) => e.work_order_id))
  const opIds = uniq(entries.map((e) => e.work_order_operation_id))

  const [josData, wosData, opsData, grnData] = await Promise.all([
    selectIn(service, 'job_orders', '*', 'id', joIds),
    selectIn(service, 'work_orders', 'id, wo_number, status', 'id', woIds),
    selectIn(service, 'work_order_routing_operations', 'id, work_order_id, operation_code, operation_name', 'id', opIds),
    selectIn(service, 'grn', '*', 'source_id', joIds, (q) => q.eq('source_type', 'JO').neq('status', 'Draft')),
  ])

  const joById = new Map<string, any>(josData.map((j: any) => [j.id, j]))
  const woById = new Map<string, any>(wosData.map((w: any) => [w.id, w]))
  const opById = new Map<string, any>(opsData.map((o: any) => [o.id, o]))

  const grns = grnData as any[]
  const lineQtyByGrn = new Map<string, number>()
  const grnWithLines = new Set<string>()
  if (grns.length > 0) {
    const lines = await selectIn(service, 'grn_line_items', 'grn_id, received_qty', 'grn_id', grns.map((g) => g.id))
    for (const l of lines) {
      grnWithLines.add(l.grn_id)
      lineQtyByGrn.set(l.grn_id, (lineQtyByGrn.get(l.grn_id) ?? 0) + (Number(l.received_qty) || 0))
    }
  }
  const grnQty = (g: any) => (grnWithLines.has(g.id) ? lineQtyByGrn.get(g.id) ?? 0 : Number(g.received_qty) || 0)

  const codes = uniq(entries.map((e) => joById.get(e.job_order_id)?.component_code))
  const masterByKey = new Map<string, { qc_required: boolean | null; uoms: string[] }>()
  if (codes.length > 0) {
    const { data: master, error } = await service
      .from('inventory_items')
      .select('item_code, qc_required, inventory_uoms ( name, abbreviation )')
      .in('item_code', codes)
    if (error) throw new Error(error.message)
    for (const row of (master ?? []) as any[]) {
      const u = Array.isArray(row.inventory_uoms) ? row.inventory_uoms[0] : row.inventory_uoms
      masterByKey.set(normCode(row.item_code), {
        qc_required: typeof row.qc_required === 'boolean' ? row.qc_required : null,
        uoms: [u?.name, u?.abbreviation].filter(Boolean) as string[],
      })
    }
  }

  const current = excludeGrnId ? grns.find((g) => g.id === excludeGrnId) : undefined
  // Creation order = receipt_seq (assigned when a GRN is created, script 133); created_at only if it is missing.
  // The editable GRN Date is never used.
  const createdBefore = (a: MatchedGrn, b: { created_at: string; id: string; receipt_seq?: number | string | null }) => {
    if (a.receipt_seq != null && b.receipt_seq != null) return Number(a.receipt_seq) < Number(b.receipt_seq)
    const ta = new Date(a.created_at).getTime()
    const tb = new Date(b.created_at).getTime()
    return ta !== tb ? ta < tb : a.id < b.id
  }

  return entries.map((entry) => {
    const jo = joById.get(entry.job_order_id)
    const wo = entry.work_order_id ? woById.get(entry.work_order_id) : undefined
    const op = entry.work_order_operation_id ? opById.get(entry.work_order_operation_id) : undefined

    let linkError: string | null = null
    if (!jo) linkError = 'The Job Order of this sending could not be found.'
    else if (!entry.work_order_id || jo.work_order_id !== entry.work_order_id)
      linkError = 'The sending is not linked to the Work Order of its Job Order.'
    else if (!wo) linkError = 'The Work Order of this sending could not be found.'
    else if (!entry.work_order_operation_id || jo.work_order_operation_id !== entry.work_order_operation_id)
      linkError = 'The sending is not linked to the operation of its Job Order.'
    else if (!op || op.work_order_id !== entry.work_order_id)
      linkError = 'The Work Order operation of this sending could not be found in the saved route.'
    else if (!entry.vendor_id || jo.vendor_id !== entry.vendor_id)
      linkError = 'The vendor of this sending does not match its Job Order.'
    else if (!clean(jo.component_code)) linkError = 'The Job Order has no component.'

    const isRw = entry.__kind === 'RW'
    // A /RW sending only counts receipts saved against it; the legacy "no sending link" receipts belong to the original.
    const matched: MatchedGrn[] = grns
      .filter(
        (g) =>
          g.source_sending_id === entry.id ||
          (!isRw && !g.source_sending_id && !clean(g.rework_reference) && g.source_id === entry.job_order_id),
      )
      .map((g) => ({ id: g.id, created_at: g.created_at, receipt_seq: g.receipt_seq ?? null, qty: grnQty(g) }))

    const sum = (xs: MatchedGrn[]) => round3(xs.reduce((s, x) => s + x.qty, 0))
    const all = sum(matched)
    const others = sum(matched.filter((m) => m.id !== excludeGrnId))
    const earlier = current
      ? sum(matched.filter((m) => m.id !== excludeGrnId && createdBefore(m, current)))
      : others

    const sentQty = Number(entry.qty) || 0
    const master = masterByKey.get(normCode(jo?.component_code))
    const joQc = String(jo?.qc_required ?? '').trim().toLowerCase()
    const qcRequired = master?.qc_required ?? (joQc === 'yes' ? true : joQc === 'no' ? false : null)
    const uom = clean(jo?.uom) ?? master?.uoms[1] ?? master?.uoms[0] ?? ''

    const context: JoSendingContext = {
      sending_id: entry.id,
      kind: isRw ? 'RW' : 'ORIGINAL',
      rework_reference: isRw ? clean(entry.rework_reference) : null,
      jo_id: entry.job_order_id,
      jo_number: jo?.jo_number ?? '',
      wo_id: entry.work_order_id ?? null,
      wo_number: wo?.wo_number ?? null,
      wo_status: wo?.status ?? null,
      process: op ? `${op.operation_code} - ${op.operation_name}` : clean(jo?.operation_name),
      vendor_name: clean(jo?.vendor_name),
      vendor_code: clean(jo?.vendor_code),
      sent_date: isRw ? String(entry.sent_date ?? '').slice(0, 10) : istDate(entry.sent_at),
      sent_qty: sentQty,
      returned_qty: all,
      due_qty: Math.max(0, round3(sentQty - others)),
      component_code: clean(jo?.component_code),
      component_name: clean(jo?.component_name),
      uom: uom || null,
      link_error: linkError,
    }

    const items: PoItemLine[] = context.component_code
      ? [{
          key: normCode(context.component_code),
          item_code: context.component_code,
          item_name: context.component_name ?? context.component_code,
          uom,
          po_qty: sentQty,
          qc_required: qcRequired,
          whole_number_only: isWholeNumberUom(jo?.uom, ...(master?.uoms ?? [])),
          previously_received: earlier,
          remaining: Math.max(0, round3(sentQty - all)),
          max_receivable: Math.max(0, round3(sentQty - others)),
        }]
      : []

    return { context, items }
  })
}

/** True when the rework-sending table has not been created yet (script 188 not run). */
const isMissingReworkTable = (e: { message?: string; code?: string } | null | undefined) =>
  !!e && (e.code === '42P01' || e.code === 'PGRST205' || /job_order_rework_sendings/i.test(e.message ?? ''))

/**
 * Every actual sending that still has quantity due back: each Active original sending and each saved /RW sending,
 * each with its own balance and no age or row-count limit. A sending whose required source link is broken is still
 * listed, with link_error set, so it is visible with a reason and blocked from selection/receipt.
 */
export async function listEligibleJoSendings(service: SupabaseClient): Promise<JoSendingContext[]> {
  const entries: any[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await service
      .from('job_order_send_entries')
      .select('*')
      .eq('status', 'Active')
      .order('sent_at', { ascending: false })
      .range(from, from + PAGE - 1)
    if (error) throw new Error(error.message)
    entries.push(...(data ?? []))
    if (!data || data.length < PAGE) break
  }

  const rework: any[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await service
      .from('job_order_rework_sendings')
      .select('*')
      .order('created_at', { ascending: false })
      .range(from, from + PAGE - 1)
    if (error) {
      if (isMissingReworkTable(error)) break
      throw new Error(error.message)
    }
    rework.push(...(data ?? []))
    if (!data || data.length < PAGE) break
  }

  const loaded = await loadJoSendings(service, [...entries, ...rework.map(rwAsEntry)])
  return loaded
    .map((l) => l.context)
    .filter((c) => c.due_qty > 0)
    .sort(
      (a, b) =>
        b.sent_date.localeCompare(a.sent_date) ||
        a.jo_number.localeCompare(b.jo_number) ||
        (a.rework_reference ?? '').localeCompare(b.rework_reference ?? ''),
    )
}

export async function loadJoSending(
  service: SupabaseClient,
  sendingId: string,
  excludeGrnId?: string | null,
): Promise<JoSendingLoad | null> {
  const { data: entry, error } = await service.from('job_order_send_entries').select('*').eq('id', sendingId).maybeSingle()
  if (error) throw new Error(error.message)
  if (entry) return (await loadJoSendings(service, [entry], excludeGrnId))[0] ?? null

  const { data: rw, error: rwError } = await service
    .from('job_order_rework_sendings')
    .select('*')
    .eq('id', sendingId)
    .maybeSingle()
  if (rwError) {
    if (isMissingReworkTable(rwError)) return null
    throw new Error(rwError.message)
  }
  if (!rw) return null
  return (await loadJoSendings(service, [rwAsEntry(rw)], excludeGrnId))[0] ?? null
}

/** Display-only source of a saved GRN: its own sending, else the Job Order's active sending (older receipts). */
export async function loadJoSourceForGrn(
  service: SupabaseClient,
  grn: Record<string, any>,
): Promise<JoSendingLoad | null> {
  let sendingId: string | null = clean(grn.source_sending_id)
  if (!sendingId && grn.source_id) {
    const { data } = await service
      .from('job_order_send_entries')
      .select('id')
      .eq('job_order_id', grn.source_id)
      .eq('status', 'Active')
      .maybeSingle()
    sendingId = data?.id ?? null
  }
  if (!sendingId) return null
  return loadJoSending(service, sendingId, grn.id)
}

export interface JoReceiptInput {
  action: 'draft' | 'create' | 'amend'
  grnId?: string | null
  sendingId: string
  header: Record<string, any>
  lines: { item_code?: string; received_qty?: unknown }[]
  reason?: string
  requestKey?: string | null
  expectedVersion?: number | null
}

export type JoReceiptResult =
  | { ok: true; id: string }
  | { ok: false; status: number; error: string; missing?: string[] }

const REQUIRED_DELIVERY_FIELDS: { key: string; label: string }[] = [
  { key: 'invoice_number', label: 'Invoice Number' },
  { key: 'invoice_date', label: 'Invoice Date' },
  { key: 'vehicle_no', label: 'Vehicle No.' },
]

/**
 * Validates a Job Order receipt server-side from the saved sending (never from client-supplied names or flags)
 * and saves it through the atomic grn_save_jo_receipt() function, which rechecks the source and the
 * remaining quantity while holding a lock on the sending.
 */
export async function saveGrnJoReceipt(
  service: SupabaseClient,
  user: { id: string; email?: string | null },
  input: JoReceiptInput,
): Promise<JoReceiptResult> {
  const { action } = input
  if (!['draft', 'create', 'amend'].includes(action)) return { ok: false, status: 400, error: 'Invalid action.' }
  if (!input.sendingId) return { ok: false, status: 400, error: 'Select the sending this return is against.' }
  if (action === 'amend' && !input.grnId) return { ok: false, status: 400, error: 'GRN id is required.' }
  if (action === 'amend' && !String(input.reason ?? '').trim()) {
    return { ok: false, status: 400, error: 'Reason for Amendment is required.' }
  }
  if (clean(input.header?.rework_reference)) {
    return { ok: false, status: 400, error: 'Select the rework sending from the Sending (JO Reference) list. Nothing was saved.' }
  }

  // Retry / double click / lost response of the same "Create GRN": return the receipt already created for this key
  // instead of re-validating against a balance that this very receipt has since consumed.
  if (action === 'create' && clean(input.requestKey)) {
    const { data: already } = await service
      .from('grn')
      .select('id, source_type, source_sending_id')
      .eq('request_key', input.requestKey)
      .maybeSingle()
    if (already && already.source_type === 'JO' && already.source_sending_id === input.sendingId) {
      return { ok: true, id: already.id }
    }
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

  const loaded = await loadJoSending(service, input.sendingId, input.grnId)
  if (!loaded) return { ok: false, status: 404, error: 'The selected sending was not found. Nothing was saved.' }
  if (loaded.context.link_error) {
    return { ok: false, status: 409, error: `${loaded.context.link_error} Nothing was saved.` }
  }
  // The database receipt function validates either an original or exact /RW sending under a row lock.
  // An amendment only re-checks the GRN Date / quantity when that value actually changes (the database repeats this).
  let savedDate: string | null = null
  let savedQty: number | null = null
  if (action === 'amend' && input.grnId) {
    const [{ data: savedGrn }, { data: savedLines }] = await Promise.all([
      service.from('grn').select('grn_date').eq('id', input.grnId).maybeSingle(),
      service.from('grn_line_items').select('received_qty').eq('grn_id', input.grnId),
    ])
    savedDate = savedGrn?.grn_date ? String(savedGrn.grn_date).slice(0, 10) : null
    savedQty = (savedLines ?? []).reduce((s: number, l: { received_qty: unknown }) => s + (Number(l.received_qty) || 0), 0)
  }
  const dateChanged = action !== 'amend' || savedDate === null || String(header.grn_date) !== savedDate
  if (dateChanged && String(header.grn_date) < loaded.context.sent_date) {
    return { ok: false, status: 400, error: `GRN Date cannot be before the Sent Date (${loaded.context.sent_date}) of the selected sending.` }
  }

  const item = loaded.items[0]
  if (!item) return { ok: false, status: 409, error: 'The selected sending has no component. Nothing was saved.' }

  const lines: { item_code: string; received_qty: number; qc_required: boolean | null }[] = []
  for (const raw of input.lines ?? []) {
    const key = normCode(raw?.item_code)
    if (!key) continue
    if (key !== item.key) return { ok: false, status: 400, error: `Item "${String(raw.item_code)}" is not the component of the selected sending.` }
    const qtyError = validateReceivedQty(raw.received_qty, item.whole_number_only, item.item_code)
    if (qtyError) return { ok: false, status: 400, error: qtyError }
    const qty = parseReceivedQty(raw.received_qty)
    if (qty <= 0) continue
    const qtyUnchanged = action === 'amend' && savedQty !== null && Math.round(savedQty * 1000) === Math.round(qty * 1000)
    if (action !== 'draft' && !qtyUnchanged && qty > item.max_receivable) {
      return {
        ok: false,
        status: 400,
        error: `${item.item_code}: Received Qty (${qty}) is above the quantity still due back (${item.max_receivable}).`,
      }
    }
    lines.push({ item_code: item.item_code, received_qty: qty, qc_required: item.qc_required })
  }
  if (action !== 'draft' && lines.length === 0) {
    return { ok: false, status: 400, error: 'Enter a Received Qty greater than zero.' }
  }

  const { data: profile } = await service.from('profiles').select('name').eq('id', user.id).maybeSingle()
  const userName = profile?.name || user.email || null

  // Destination is no longer entered on the form: a saved receipt keeps the value it already has.
  let destination = 'Stores'
  if (input.grnId) {
    const { data: existing } = await service.from('grn').select('destination').eq('id', input.grnId).maybeSingle()
    destination = clean(existing?.destination) ?? 'Stores'
  }

  const { data, error } = await service.rpc('grn_save_jo_receipt', {
    p_action: action,
    p_grn_id: input.grnId ?? null,
    p_sending_id: input.sendingId,
    p_header: {
      grn_date: header.grn_date,
      invoice_number: clean(header.invoice_number),
      invoice_date: clean(header.invoice_date),
      invoice_amount: clean(header.invoice_amount),
      vehicle_no: clean(header.vehicle_no),
      dc_number: clean(header.dc_number),
      destination,
      remarks: clean(header.remarks),
    },
    p_lines: lines,
    p_user_id: user.id,
    p_user_name: userName,
    p_reason: input.reason ?? null,
    p_request_key: input.requestKey ?? null,
    p_expected_version: input.expectedVersion ?? null,
  })

  if (error) {
    const missingFn = /grn_save_jo_receipt|could not find the function/i.test(error.message)
    return {
      ok: false,
      status: missingFn ? 500 : 409,
      error: missingFn
        ? 'Job Order GRN database update is pending: run scripts/185_grn_jo_returns_source_sending.sql in Supabase first.'
        : error.message,
    }
  }
  return { ok: true, id: data as string }
}
