import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/inventory/product-links?product_id=...
// Returns all item links for a product, with item details joined.
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const product_id = searchParams.get('product_id')?.trim() ?? ''

  if (!product_id) {
    return NextResponse.json({ error: 'product_id is required.' }, { status: 400 })
  }

  const service = getServiceClient()
  const { data, error } = await service
    .from('product_item_links')
    .select(`
      id,
      product_id,
      item_id,
      quantity,
      notes,
      created_at,
      inventory_items (
        id,
        item_code,
        item_name,
        level,
        inventory_uoms ( id, name, abbreviation )
      )
    `)
    .eq('product_id', product_id)
    .order('created_at', { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ links: data ?? [] })
}

// POST /api/inventory/product-links
// Body: { product_id, item_ids: string[], quantity?: number }
// Upserts all given item_ids for the product (ignores duplicates).
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { product_id, item_ids, items, quantity = 1, notes = null } = body

  if (!product_id) {
    return NextResponse.json({ error: 'product_id is required.' }, { status: 400 })
  }

  // Normalise: accept either items:[{item_id,quantity}] or legacy item_ids:[string]
  let normalised: { item_id: string; quantity: number; notes: string | null }[]
  if (Array.isArray(items) && items.length > 0) {
    normalised = items.map((i: { item_id: string; quantity?: number; notes?: string }) => ({
      item_id:  i.item_id,
      quantity: Number(i.quantity) || 1,
      notes:    i.notes ?? null,
    }))
  } else if (Array.isArray(item_ids) && item_ids.length > 0) {
    normalised = item_ids.map((item_id: string) => ({
      item_id,
      quantity: Number(quantity) || 1,
      notes:    notes ?? null,
    }))
  } else {
    return NextResponse.json({ error: 'items or item_ids must be a non-empty array.' }, { status: 400 })
  }

  const service = getServiceClient()

  const rows = normalised.map(i => ({
    product_id,
    item_id:    i.item_id,
    quantity:   i.quantity,
    notes:      i.notes,
    created_by: user.id,
  }))

  const { data, error } = await service
    .from('product_item_links')
    .upsert(rows, { onConflict: 'product_id,item_id', ignoreDuplicates: false })
    .select()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ links: data }, { status: 201 })
}

// DELETE /api/inventory/product-links
// Body: { product_id, item_ids: string[] }
// Removes specific item links for the product.
export async function DELETE(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { product_id, item_ids } = body

  if (!product_id) {
    return NextResponse.json({ error: 'product_id is required.' }, { status: 400 })
  }
  if (!Array.isArray(item_ids) || item_ids.length === 0) {
    return NextResponse.json({ error: 'item_ids must be a non-empty array.' }, { status: 400 })
  }

  const service = getServiceClient()
  const { error } = await service
    .from('product_item_links')
    .delete()
    .eq('product_id', product_id)
    .in('item_id', item_ids)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
