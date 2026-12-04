import type { SupabaseClient } from '@supabase/supabase-js'
import { collectPoItems } from '@/lib/grn-receipts'

/** The PO details a GRN depends on: Supplier, Items and PO Quantities. */
export interface PoSnapshot {
  supplier_id: string | null
  supplier_code: string | null
  supplier_name: string | null
  items: { key: string; item_code: string; item_name: string; uom: string; po_qty: number }[]
}

const clean = (v: unknown) => {
  const s = String(v ?? '').trim()
  return s === '' ? null : s
}

export function buildPoSnapshot(po: Record<string, any>): PoSnapshot {
  return {
    supplier_id: clean(po.supplier_id),
    supplier_code: clean(po.supplier_code),
    supplier_name: clean(po.supplier_name),
    items: collectPoItems(po)
      .map((i) => ({
        key: i.key,
        item_code: i.item_code,
        item_name: i.item_name,
        uom: i.uom,
        po_qty: Number(Number(i.po_qty).toFixed(3)),
      }))
      .sort((a, b) => a.key.localeCompare(b.key)),
  }
}

function isSnapshot(v: unknown): v is PoSnapshot {
  return !!v && typeof v === 'object' && Array.isArray((v as PoSnapshot).items)
}

function normalise(s: PoSnapshot) {
  return JSON.stringify({
    supplier_id: clean(s.supplier_id),
    supplier_code: clean(s.supplier_code),
    supplier_name: clean(s.supplier_name),
    items: [...s.items]
      .map((i) => ({
        key: i.key,
        item_name: clean(i.item_name),
        uom: clean(i.uom),
        po_qty: Number(Number(i.po_qty).toFixed(3)),
      }))
      .sort((a, b) => a.key.localeCompare(b.key)),
  })
}

const fmt = (n: number) => String(Number(Number(n).toFixed(3)))

export function describePoChanges(prev: PoSnapshot, next: PoSnapshot): string[] {
  const out: string[] = []
  const sup = (s: PoSnapshot) => s.supplier_name || s.supplier_code || '—'
  if (
    clean(prev.supplier_id) !== clean(next.supplier_id) ||
    clean(prev.supplier_code) !== clean(next.supplier_code) ||
    clean(prev.supplier_name) !== clean(next.supplier_name)
  ) {
    out.push(`Supplier: ${sup(prev)} → ${sup(next)}`)
  }

  const before = new Map(prev.items.map((i) => [i.key, i]))
  const after = new Map(next.items.map((i) => [i.key, i]))
  for (const [key, item] of after) {
    const old = before.get(key)
    if (!old) {
      out.push(`${item.item_code}: added to the PO, PO Quantity ${fmt(item.po_qty)}`)
      continue
    }
    if (Number(old.po_qty) !== Number(item.po_qty)) {
      out.push(`${item.item_code}: PO Quantity ${fmt(old.po_qty)} → ${fmt(item.po_qty)}`)
    }
    if (clean(old.item_name) !== clean(item.item_name)) {
      out.push(`${item.item_code}: Item Name ${old.item_name || '—'} → ${item.item_name || '—'}`)
    }
    if (clean(old.uom) !== clean(item.uom)) {
      out.push(`${item.item_code}: UOM ${old.uom || '—'} → ${item.uom || '—'}`)
    }
  }
  for (const [key, item] of before) {
    if (!after.has(key)) out.push(`${item.item_code}: removed from the PO`)
  }
  return out
}

export interface PoReview {
  required: boolean
  changes: string[]
  po: Record<string, any>
}

/**
 * For a saved GRN Draft: compares the PO details the draft was last saved against with the latest
 * released PO. Drafts saved before the snapshot column existed have no baseline and are never flagged.
 * Never throws - a lookup problem simply means no review is requested.
 */
export async function getPoReview(service: SupabaseClient, grnId: string): Promise<PoReview | null> {
  try {
    const { data: grn } = await service.from('grn').select('*').eq('id', grnId).maybeSingle()
    if (!grn || grn.status !== 'Draft' || grn.source_type !== 'PO' || !grn.source_id) return null
    const { data: po } = await service.from('purchase_orders').select('*').eq('id', grn.source_id).maybeSingle()
    if (!po) return null

    const saved = grn.po_snapshot
    if (!isSnapshot(saved)) return { required: false, changes: [], po }

    const current = buildPoSnapshot(po)
    if (normalise(saved) === normalise(current)) return { required: false, changes: [], po }
    const changes = describePoChanges(saved, current)
    return {
      required: true,
      changes: changes.length > 0 ? changes : ['Purchase Order details changed.'],
      po,
    }
  } catch {
    return null
  }
}

/**
 * Brings a saved draft / newly created GRN in line with the latest released PO so Supplier details
 * are never outdated, and (when `refreshSnapshot`) records the PO details the receipt was saved against.
 * Fail-soft: if the snapshot column is not there yet, only the Supplier fields are updated.
 */
export async function syncGrnWithPo(
  service: SupabaseClient,
  grnId: string,
  po: Record<string, any>,
  refreshSnapshot: boolean,
): Promise<void> {
  try {
    const base = {
      supplier_code: po.supplier_code ?? null,
      supplier_name: po.supplier_name ?? null,
      source_reference_no: po.po_number ?? null,
    }
    if (refreshSnapshot) {
      const { error } = await service
        .from('grn')
        .update({ ...base, po_snapshot: buildPoSnapshot(po) })
        .eq('id', grnId)
      if (!error) return
    }
    await service.from('grn').update(base).eq('id', grnId)
  } catch {
    // Syncing is best effort; the receipt itself has already been saved.
  }
}
