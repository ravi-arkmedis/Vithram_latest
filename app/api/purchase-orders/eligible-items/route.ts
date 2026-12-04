import { createClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'
import { ELIGIBLE_PO_ITEM_TYPES, getPoServiceClient } from '@/lib/purchase-orders'

// GET /api/purchase-orders/eligible-items
// Read-only. Returns ONLY active Inventory Master items of a purchasable type, with the data the
// PO items table autofills (HSN, default GST %, current stock, UOM). Nothing is written.

function toRate(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getPoServiceClient()
  const { data, error } = await service
    .from('inventory_items')
    .select('*, inventory_item_types ( name ), inventory_uoms ( name, abbreviation )')
    .order('item_code', { ascending: true })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const items = (data ?? [])
    .filter((r: any) => (r.status ?? 'active') !== 'inactive')
    .map((r: any) => {
      const type = Array.isArray(r.inventory_item_types) ? r.inventory_item_types[0] : r.inventory_item_types
      const uom = Array.isArray(r.inventory_uoms) ? r.inventory_uoms[0] : r.inventory_uoms
      const cgst = toRate(r.cgst_rate)
      const sgst = toRate(r.sgst_rate)
      const igst = toRate(r.igst_rate)
      return {
        id: String(r.id),
        item_code: String(r.item_code ?? ''),
        item_name: String(r.item_name ?? ''),
        item_category: String(type?.name ?? ''),
        hsn_code: String(r.hsn_code ?? ''),
        uom: String(uom?.abbreviation ?? uom?.name ?? ''),
        current_stock: toRate(r.current_stock) ?? 0,
        gst_pct: igst ?? (cgst !== null || sgst !== null ? (cgst ?? 0) + (sgst ?? 0) : 0),
      }
    })
    .filter((i: { item_category: string }) => ELIGIBLE_PO_ITEM_TYPES.includes(i.item_category))

  return NextResponse.json({ items, groups: ELIGIBLE_PO_ITEM_TYPES })
}
