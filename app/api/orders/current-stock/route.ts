import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

// GET /api/orders/current-stock?codes=A,B,C
// Read-only. Returns Inventory's current_stock for items whose item_code is an
// exact match for the requested code. A code with no match (or an ambiguous
// match) is omitted, so the UI shows "Stock not available" instead of inventing 0.
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const codes = Array.from(
    new Set(
      (request.nextUrl.searchParams.get('codes') ?? '')
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
    ),
  ).slice(0, 200)
  if (codes.length === 0) return NextResponse.json({ stock: {} })

  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
  const { data, error } = await service
    .from('inventory_items')
    .select('item_code, current_stock, inventory_uoms ( abbreviation )')
    .in('item_code', codes)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const grouped = new Map<string, any[]>()
  for (const row of data ?? []) {
    const list = grouped.get(row.item_code) ?? []
    list.push(row)
    grouped.set(row.item_code, list)
  }

  const stock: Record<string, { currentStock: number; uom: string | null }> = {}
  for (const [code, rows] of grouped) {
    if (rows.length !== 1) continue
    const value = Number(rows[0].current_stock)
    if (rows[0].current_stock === null || rows[0].current_stock === undefined || !Number.isFinite(value)) continue
    const uomRel = rows[0].inventory_uoms
    const uom = (Array.isArray(uomRel) ? uomRel[0]?.abbreviation : uomRel?.abbreviation) ?? null
    stock[code] = { currentStock: value, uom }
  }
  return NextResponse.json({ stock })
}
