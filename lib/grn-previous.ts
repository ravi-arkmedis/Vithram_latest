import type { SupabaseClient } from '@supabase/supabase-js'

/** One earlier created receipt of an Item, with its effective (saved, amended) quantity. */
export interface PreviousGrnRow {
  grn_id: string
  grn_number: string
  grn_date: string | null
  item_code: string
  item_name: string
  uom: string
  received_qty: number
}

const clean = (v: unknown) => {
  const s = String(v ?? '').trim()
  return s === '' ? null : s
}

/** Creation order: receipt_seq when every receipt has one, otherwise created_at - never the editable GRN Date. */
function orderByCreation(grns: any[], includeInSeqCheck?: any): any[] {
  const useSeq = [...grns, includeInSeqCheck]
    .filter(Boolean)
    .every((g) => g.receipt_seq !== null && g.receipt_seq !== undefined)
  return [...grns].sort((a, b) => {
    if (useSeq) return Number(a.receipt_seq) - Number(b.receipt_seq)
    const d = new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    return d !== 0 ? d : String(a.id).localeCompare(String(b.id))
  })
}

/**
 * Rows for the receipts created before the given GRN (all created receipts when the GRN is new or a Draft).
 * Quantities come from the saved GRN lines, so a permitted amendment is reflected once and an old amendment
 * version is never listed as a separate delivery. Drafts are never included.
 */
async function buildRows(
  service: SupabaseClient,
  createdGrns: any[],
  currentGrnId?: string | null,
  onlyItemCode?: string | null,
): Promise<PreviousGrnRow[]> {
  const current = currentGrnId ? createdGrns.find((g) => g.id === currentGrnId) : undefined
  const ordered = orderByCreation(createdGrns.filter((g) => g.id !== currentGrnId), current)
  const earlier = current
    ? ordered.filter((g) => {
        const seqOk = g.receipt_seq != null && current.receipt_seq != null
        if (seqOk) return Number(g.receipt_seq) < Number(current.receipt_seq)
        const ta = new Date(g.created_at).getTime()
        const tb = new Date(current.created_at).getTime()
        return ta !== tb ? ta < tb : String(g.id) < String(current.id)
      })
    : ordered
  if (earlier.length === 0) return []

  const { data: lines, error } = await service
    .from('grn_line_items')
    .select('grn_id, item_code, item_name, uom, received_qty, created_at')
    .in('grn_id', earlier.map((g) => g.id))
    .order('created_at', { ascending: true })
  if (error) throw new Error(error.message)

  const linesByGrn = new Map<string, any[]>()
  for (const l of lines ?? []) {
    const list = linesByGrn.get(l.grn_id) ?? []
    list.push(l)
    linesByGrn.set(l.grn_id, list)
  }

  const rows: PreviousGrnRow[] = []
  for (const g of earlier) {
    const grnLines = linesByGrn.get(g.id)
    const entries =
      grnLines && grnLines.length > 0
        ? grnLines.map((l) => ({
            item_code: clean(l.item_code) ?? '',
            item_name: clean(l.item_name) ?? clean(l.item_code) ?? '',
            uom: clean(l.uom) ?? '',
            qty: Number(l.received_qty) || 0,
          }))
        : clean(g.component_code)
          ? [{
              item_code: String(g.component_code).trim(),
              item_name: clean(g.component_name) ?? String(g.component_code).trim(),
              uom: clean(g.uom) ?? '',
              qty: Number(g.received_qty) || 0,
            }]
          : []
    for (const e of entries) {
      if (!e.item_code) continue
      if (onlyItemCode && e.item_code.toLowerCase() !== onlyItemCode.toLowerCase()) continue
      rows.push({
        grn_id: g.id,
        grn_number: g.grn_number,
        grn_date: g.grn_date ?? null,
        item_code: e.item_code,
        item_name: e.item_name,
        uom: e.uom,
        received_qty: Number(e.qty.toFixed(3)),
      })
    }
  }
  return rows
}

/** Earlier created receipts of the same Purchase Order, one row per Item line received. */
export async function getPoPreviousGrns(
  service: SupabaseClient,
  poId: string,
  currentGrnId?: string | null,
): Promise<PreviousGrnRow[]> {
  const { data, error } = await service
    .from('grn')
    .select('*')
    .eq('source_type', 'PO')
    .eq('source_id', poId)
    .neq('status', 'Draft')
  if (error) throw new Error(error.message)
  return buildRows(service, data ?? [], currentGrnId)
}

/** Earlier created receipts against exactly one sending (original or rework); other sendings never appear. */
export async function getJoPreviousGrns(
  service: SupabaseClient,
  sendingId: string,
  currentGrnId?: string | null,
): Promise<PreviousGrnRow[]> {
  const { data: entry, error: entryErr } = await service
    .from('job_order_send_entries')
    .select('id, job_order_id')
    .eq('id', sendingId)
    .maybeSingle()
  if (entryErr) throw new Error(entryErr.message)

  let jobOrderId: string | null = entry?.job_order_id ?? null
  let isRework = false
  if (!entry) {
    const { data: rw, error: rwErr } = await service
      .from('job_order_rework_sendings')
      .select('id, job_order_id')
      .eq('id', sendingId)
      .maybeSingle()
    if (rwErr) {
      if (rwErr.code === '42P01' || rwErr.code === 'PGRST205') return []
      throw new Error(rwErr.message)
    }
    if (!rw) return []
    jobOrderId = rw.job_order_id
    isRework = true
  }

  const { data, error } = await service
    .from('grn')
    .select('*')
    .eq('source_type', 'JO')
    .eq('source_id', jobOrderId)
    .neq('status', 'Draft')
  if (error) throw new Error(error.message)

  // Same rule as the balance: this sending's own receipts, plus (original sending only) older receipts that carry
  // no sending link. A rework sending never shows the original sending's receipts.
  const matched = (data ?? []).filter(
    (g: any) =>
      g.source_sending_id === sendingId ||
      (!isRework && !g.source_sending_id && !clean(g.rework_reference)),
  )
  return buildRows(service, matched, currentGrnId)
}
