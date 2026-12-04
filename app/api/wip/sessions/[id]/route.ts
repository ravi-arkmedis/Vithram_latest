import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// PATCH /api/wip/sessions/[id] — update timer, qty, status + roll up to WO & execution
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json()

  const service = getServiceClient()

  // 1 — Update the session row itself
  const { data: session, error } = await service
    .from('wip_production_sessions')
    .update({ ...body, updated_by: user.id })
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // 2 — Roll up completed/rejected qty to work_orders whenever qty or status changes
  const isCompletionOrCountUpdate =
    body.session_status === 'Completed' ||
    body.good_qty !== undefined ||
    body.rejected_qty !== undefined

  if (isCompletionOrCountUpdate && session.work_order_id) {
    // Sum all sessions for this work order
    const { data: agg } = await service
      .from('wip_production_sessions')
      .select('good_qty, rejected_qty')
      .eq('work_order_id', session.work_order_id)

    if (agg && agg.length > 0) {
      const totalGood     = agg.reduce((s, r) => s + (Number(r.good_qty)     || 0), 0)
      const totalRejected = agg.reduce((s, r) => s + (Number(r.rejected_qty) || 0), 0)

      await service
        .from('work_orders')
        .update({ completed_qty: totalGood, rejected_qty: totalRejected })
        .eq('id', session.work_order_id)
    }
  }

  // 3 — Roll up to work_order_operation_executions when status changes
  if (body.session_status && session.execution_id) {
    const executionStatus =
      body.session_status === 'Completed'   ? 'Completed'   :
      body.session_status === 'In Progress' ? 'In Progress' :
      body.session_status === 'Paused'      ? 'On Hold'     : undefined

    if (executionStatus) {
      const executionUpdate: Record<string, unknown> = {
        status:        executionStatus,
        progress_pct:  body.session_status === 'Completed' ? 100 : undefined,
        actual_finish: body.session_status === 'Completed' ? new Date().toISOString() : undefined,
        operator_name: session.operator_name  ?? undefined,
        machine_name:  session.machine_name   ?? undefined,
        updated_by:    user.id,
      }
      // Remove undefined fields so we don't overwrite with null
      Object.keys(executionUpdate).forEach(k => executionUpdate[k] === undefined && delete executionUpdate[k])

      await service
        .from('work_order_operation_executions')
        .update(executionUpdate)
        .eq('id', session.execution_id)
    }
  }

  return NextResponse.json({ session })
}
