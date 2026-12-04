import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

// GET /api/job-orders/wo-operations?work_order_id=...&exclude_jo_id=...
// The Work Order's own operations in saved sequence, each marked with the active Job Order (if any)
// it is already linked to. A link never means the operation is Completed; Cancelled JOs do not count.
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const params = new URL(request.url).searchParams
  const workOrderId = params.get('work_order_id')
  const excludeJoId = params.get('exclude_jo_id')
  if (!workOrderId) return NextResponse.json({ operations: [] })

  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )

  const { data: ops, error } = await service
    .from('work_order_routing_operations')
    .select('*')
    .eq('work_order_id', workOrderId)
    .order('seq_no', { ascending: true })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  let linkQuery = service
    .from('job_orders')
    .select('id, jo_number, status, work_order_operation_id, created_at')
    .eq('work_order_id', workOrderId)
    .not('work_order_operation_id', 'is', null)
    .neq('status', 'Cancelled')
    .order('created_at', { ascending: true })
  if (excludeJoId) linkQuery = linkQuery.neq('id', excludeJoId)
  const { data: links, error: linkErr } = await linkQuery

  // Before script 175 the link column does not exist: nothing is marked as linked.
  const linkByOperation = new Map<string, { id: string; jo_number: string | null; status: string | null }>()
  if (!linkErr) {
    for (const jo of links ?? []) {
      if (!linkByOperation.has(jo.work_order_operation_id)) {
        linkByOperation.set(jo.work_order_operation_id, { id: jo.id, jo_number: jo.jo_number ?? null, status: jo.status ?? null })
      }
    }
  }

  const operations = (ops ?? []).map((op: any) => {
    const link = linkByOperation.get(op.id)
    return {
      id: op.id,
      seq_no: op.seq_no,
      operation_code: op.operation_code ?? '',
      operation_name: op.operation_name ?? '',
      work_center_code: op.work_center_code ?? '',
      remarks: op.remarks ?? '',
      linked_jo_id: link?.id ?? null,
      linked_jo_number: link?.jo_number ?? null,
      linked_jo_status: link?.status ?? null,
    }
  })

  return NextResponse.json({ operations })
}
