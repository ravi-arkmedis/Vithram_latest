import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'

// Read-only lookup of the records a quotation line can be built from:
//   ?type=product    -> Product Master only
//   ?type=component  -> Inventory Master only
// Stock quantities are deliberately never returned — Quantity on a
// quotation is always entered by the user.

interface LineItemOption {
  id: string
  item_id: string
  description: string
  unit: string
  rate: string
  hsn_code: string
  cgst_rate: string
  sgst_rate: string
  igst_rate: string
}

function toRate(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function fmt(n: number | null): string {
  return n === null ? '' : String(n)
}

// Masters may hold only some of the three rates; fill the gaps sensibly
// (IGST = CGST + SGST, and CGST = SGST = IGST / 2).
function gstRates(r: Record<string, unknown>) {
  const c = toRate(r.cgst_rate)
  const s = toRate(r.sgst_rate)
  const i = toRate(r.igst_rate)
  const cgst = c ?? (i !== null ? i / 2 : null)
  const sgst = s ?? (i !== null ? i / 2 : null)
  const igst = i ?? (c !== null || s !== null ? (c ?? 0) + (s ?? 0) : null)
  return { cgst_rate: fmt(cgst), sgst_rate: fmt(sgst), igst_rate: fmt(igst) }
}

export async function GET(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const type = new URL(request.url).searchParams.get('type')
  if (type !== 'product' && type !== 'component') {
    return NextResponse.json({ error: 'type must be "product" or "component".' }, { status: 400 })
  }

  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )

  if (type === 'product') {
    const { data, error } = await service
      .from('product_master')
      .select('*')
      .order('product_code', { ascending: true })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    const items: LineItemOption[] = (data ?? [])
      .filter((p: Record<string, unknown>) => (p.status ?? 'active') !== 'inactive')
      .map((p: Record<string, unknown>) => ({
        id: String(p.id),
        item_id: String(p.product_code ?? ''),
        description: String(p.product_name ?? p.product_description ?? ''),
        unit: String(p.uom ?? ''),
        // Product Master has no selling rate, so the user enters it on the quotation.
        rate: '',
        hsn_code: String(p.hsn_code ?? ''),
        ...gstRates(p),
      }))
    return NextResponse.json({ items })
  }

  const { data, error } = await service
    .from('inventory_items')
    .select('*, inventory_uoms ( id, name, abbreviation )')
    .order('item_code', { ascending: true })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const items: LineItemOption[] = (data ?? [])
    .filter((c: Record<string, unknown>) => (c.status ?? 'active') !== 'inactive')
    .map((c: Record<string, unknown>) => {
      const uom = c.inventory_uoms as { name?: string; abbreviation?: string } | null
      return {
        id: String(c.id),
        item_id: String(c.item_code ?? ''),
        description: String(c.item_name ?? ''),
        unit: String(uom?.abbreviation ?? uom?.name ?? ''),
        rate: fmt(toRate(c.selling_rate)),
        hsn_code: String(c.hsn_code ?? ''),
        ...gstRates(c),
      }
    })
  return NextResponse.json({ items })
}
