import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { normCode } from '@/lib/grn-receipts'
import { loadStageData } from '@/lib/inventory/receipt-stages'

const STAGES = ['on_order', 'pending_qc', 'ready_for_stores'] as const

// GET /api/inventory/items/[id]/stage-records?stage=on_order|pending_qc|ready_for_stores
// Read-only supporting records for one Item and one receipt stage. Uses the same calculation
// as the Inventory list, so the records always add up to the list quantity.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const stage = request.nextUrl.searchParams.get('stage') ?? ''
  if (!(STAGES as readonly string[]).includes(stage)) {
    return NextResponse.json({ error: 'Invalid stage' }, { status: 400 })
  }

  const { id: slug } = await params
  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )

  const { data: rows, error } = await service
    .from('inventory_items')
    .select('id, item_code, item_name, inventory_uoms ( abbreviation, name )')
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const item =
    (rows ?? []).find((r: any) => r.id === slug) ??
    (rows ?? []).find((r: any) => r.item_code.toLowerCase().replace(/-/g, '') === slug)
  if (!item) return NextResponse.json({ error: 'Item not found' }, { status: 404 })

  let data
  try {
    data = await loadStageData(service)
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? 'Could not load stage records' }, { status: 500 })
  }

  if (data.joError && stage !== 'on_order') {
    return NextResponse.json(
      { error: `Job Order returns could not be read, so this list would be incomplete: ${data.joError}` },
      { status: 500 },
    )
  }

  const key = normCode((item as any).item_code)
  const map =
    stage === 'on_order' ? data.onOrder : stage === 'pending_qc' ? data.pendingQc : data.readyForStores
  const records = map.get(key) ?? []
  const total = Math.round(
    records.reduce((s: number, r: any) => s + Number(stage === 'on_order' ? r.remaining_qty : r.stage_qty) || 0, 0) * 1000,
  ) / 1000

  // Route-blocked JO returns are listed separately (needs resolution) and never added to the total.
  const blockedRecords = stage === 'ready_for_stores' ? data.blockedReadyForStores.get(key) ?? [] : []

  return NextResponse.json({
    blocked_records: blockedRecords,
    item: {
      id: (item as any).id,
      item_code: (item as any).item_code,
      item_name: (item as any).item_name,
      uom: (item as any).inventory_uoms?.abbreviation ?? (item as any).inventory_uoms?.name ?? null,
    },
    stage,
    total,
    records,
  })
}
