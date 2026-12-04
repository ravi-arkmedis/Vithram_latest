import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

// Map URL segment → actual Supabase table name
const TABLE_MAP: Record<string, string> = {
  'item-types':           'inventory_item_types',
  'categories':           'inventory_categories',
  'uoms':                 'inventory_uoms',
  'fulfillment-methods':  'inventory_fulfillment_methods',
  'store-locations':      'inventory_store_locations',
}

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/inventory/lookup/[type] — returns all options ordered by sort_order
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ type: string }> },
) {
  const { type } = await params

  const tableName = TABLE_MAP[type]
  if (!tableName) {
    return NextResponse.json({ error: 'Unknown lookup type.' }, { status: 400 })
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const { data, error } = await service
    .from(tableName)
    .select('id, name, sort_order')
    .order('sort_order', { ascending: true })
    .order('name',       { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ items: data })
}

// POST /api/inventory/lookup/[type] — inserts a new option; returns the new row
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ type: string }> },
) {
  const { type } = await params

  const tableName = TABLE_MAP[type]
  if (!tableName) {
    return NextResponse.json({ error: 'Unknown lookup type.' }, { status: 400 })
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const name: string = body.name?.trim() ?? ''
  if (!name) {
    return NextResponse.json({ error: 'Name is required.' }, { status: 400 })
  }

  const service = getServiceClient()

  // Get the current max sort_order so the new item goes to the bottom
  const { data: maxRow } = await service
    .from(tableName)
    .select('sort_order')
    .order('sort_order', { ascending: false })
    .limit(1)
    .single()

  const nextOrder = (maxRow?.sort_order ?? 0) + 1

  const insertPayload: Record<string, unknown> = { name, sort_order: nextOrder }

  // inventory_uoms also has an abbreviation column — default to the name
  if (type === 'uoms') {
    insertPayload.abbreviation = body.abbreviation?.trim() || name
  }

  const { data, error } = await service
    .from(tableName)
    .insert(insertPayload)
    .select('id, name, sort_order')
    .single()

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json({ error: `"${name}" already exists.` }, { status: 409 })
    }
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ item: data }, { status: 201 })
}
