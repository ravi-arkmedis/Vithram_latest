import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { getJoMaterialSource, materialReleaseBlockMessage } from '@/lib/job-order-server'
import { getReplacementMaterialSource, replacementReleaseBlockMessage } from '@/lib/job-order-replacement'

// GET /api/job-orders/wo-materials?work_order_id=...&operation_id=...&exclude_jo_id=...
// Strictly read-only. For a normal first Job Order: the Work Order's confirmed Stores issue lines
// (the material that is really with the Job Order), the planned items Stores has not confirmed,
// and any line that is already dispatched or returned. Nothing is created, reserved or moved here.
// With replacement_grn_line_item_id: only the NEW Stores issue made for that replacement request.
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const params = new URL(request.url).searchParams
  const workOrderId = params.get('work_order_id')
  if (!workOrderId) return NextResponse.json({ normal_first_jo: false, rows: [], missing: [], has_plan: false, issue_date: null, error: null, release_block: null })

  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )

  const replacementLineId = params.get('replacement_grn_line_item_id')
  if (replacementLineId) {
    const chosen = (params.get('chosen_line_ids') ?? '').split(',').map(s => s.trim()).filter(Boolean)
    const source = await getReplacementMaterialSource(service, {
      workOrderId,
      grnLineItemId: replacementLineId,
      excludeJoId: params.get('exclude_jo_id') || null,
      chosenLineIds: chosen,
    })
    return NextResponse.json({ ...source, release_block: replacementReleaseBlockMessage(source) })
  }

  const source = await getJoMaterialSource(service, {
    workOrderId,
    operationId: params.get('operation_id') || null,
    excludeJoId: params.get('exclude_jo_id') || null,
  })

  return NextResponse.json({ ...source, release_block: materialReleaseBlockMessage(source) })
}
