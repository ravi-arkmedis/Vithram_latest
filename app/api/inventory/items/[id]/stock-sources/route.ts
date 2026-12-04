import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/inventory/items/[id]/stock-sources — read-only receipt sources for one item, each with
// its own Current / Reserved / Available and the GRN, supplier and heat details it came from.
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const service = getServiceClient()

  const { data, error } = await service
    .from('inventory_stock_source_balances')
    .select('*')
    .eq('inventory_item_id', id)
    .order('posted_at', { ascending: false })

  if (error) {
    const pending = /inventory_stock_source_balances|does not exist|schema cache/i.test(error.message)
    return NextResponse.json(
      {
        error: pending
          ? 'Inventory database update is pending: run scripts/158_inventory_stock_sources_and_wo_handover.sql in Supabase first.'
          : error.message,
      },
      { status: 500 },
    )
  }

  return NextResponse.json({ sources: data ?? [] })
}
