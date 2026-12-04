import type { SupabaseClient } from '@supabase/supabase-js'

interface GrnLike {
  id: string
  grn_number: string | null
  component_code: string | null
  component_name: string | null
  uom: string | null
  accepted_qty: number | string | null
  source_type: string | null
  source_id: string | null
  source_reference_no: string | null
  destination: string | null
}

/**
 * Shared side-effect applied whenever a GRN (goods receipt against a
 * Purchase Order or Job Order) is accepted — from either the Goods
 * Receipt Notes screen (/dashboard/grn) or the unified QC Inspection
 * screen (/dashboard/quality-inspection).
 *
 * Writes a `stores_transactions` ledger entry and increments
 * `inventory_items.current_stock` for the matching item, mirroring the
 * existing WO "QC Passed" flow in /api/qc so accepted goods show up in
 * Inventory Levels the same way regardless of which screen approved them.
 *
 * Silently no-ops if there's nothing to post (no accepted qty, or no
 * matching inventory item by item_code) — GRNs aren't required to be
 * linked to a tracked inventory item.
 */
export async function applyGrnAcceptanceToInventory(
  service: SupabaseClient,
  grn: GrnLike,
  userId: string,
): Promise<void> {
  const acceptedQty = Number(grn.accepted_qty ?? 0)
  if (!grn.component_code || !Number.isFinite(acceptedQty) || acceptedQty <= 0) return

  const { data: inv } = await service
    .from('inventory_items')
    .select('id,current_stock')
    .eq('item_code', grn.component_code)
    .maybeSingle()

  if (!inv) return

  const stockBefore = Number(inv.current_stock ?? 0)
  const stockAfter = stockBefore + acceptedQty

  await service.from('stores_transactions').insert({
    transaction_type: 'GRN_ACCEPTED',
    inventory_item_id: inv.id,
    item_code: grn.component_code,
    item_name: grn.component_name,
    uom: grn.uom,
    qty_change: acceptedQty,
    stock_before: stockBefore,
    stock_after: stockAfter,
    source_type: 'GRN',
    source_id: grn.id,
    source_reference_no: grn.grn_number || grn.source_reference_no,
    store_location: grn.destination || 'Stores',
    remarks: `GRN ${grn.grn_number ?? ''} accepted (${grn.source_type ?? ''} ${grn.source_reference_no ?? ''})`.trim(),
    transaction_date: new Date().toISOString().split('T')[0],
    created_by: userId,
  })

  await service.from('inventory_items').update({ current_stock: stockAfter }).eq('id', inv.id)
}
