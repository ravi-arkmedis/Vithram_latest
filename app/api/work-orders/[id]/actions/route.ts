import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { recordWoEvent } from '@/lib/work-order-history'
import { WO_SETUP_HINT, deriveWoCapabilities, evaluateWoLocks } from '@/lib/work-order-lifecycle'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// POST /api/work-orders/[id]/actions  { action: 'hold' | 'resume' | 'cancel', reason }
// Each action is re-validated on the server against the current status and downstream events,
// updates only when the status is still what was checked, and writes its History event
// only after the update has succeeded.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json().catch(() => ({}))
  const action = String(body.action ?? '')
  const reason = String(body.reason ?? '').trim()
  const service = getServiceClient()

  if (!['hold', 'resume', 'cancel'].includes(action)) {
    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
  }

  const { data: wo, error: loadErr } = await service.from('work_orders').select('*').eq('id', id).maybeSingle()
  if (loadErr) return NextResponse.json({ error: loadErr.message }, { status: 500 })
  if (!wo) return NextResponse.json({ error: 'Work order not found.' }, { status: 404 })

  const locks = await evaluateWoLocks(service, wo)
  const caps = deriveWoCapabilities(wo, locks)
  const now = new Date().toISOString()
  let patch: Record<string, unknown>
  let historyAction: string
  let details: string

  if (action === 'hold') {
    if (!caps.canHold) return NextResponse.json({ error: `A work order in status ${wo.status} cannot be put on hold.` }, { status: 409 })
    if (!reason) return NextResponse.json({ error: 'Reason for Hold is required.' }, { status: 400 })
    patch = { status: 'On Hold', hold_reason: reason, held_at: now, held_by: user.id }
    historyAction = 'Held'
    details = `Work order ${wo.wo_number} put on hold (was ${wo.status}).`
  } else if (action === 'resume') {
    if (!caps.canResume) return NextResponse.json({ error: 'Only a work order that is On Hold can be resumed.' }, { status: 409 })
    // Resume returns to the status the work order really had: In Process if production started, else Released.
    const resumeTo = locks.executionStarted ? 'In Process' : 'Released'
    patch = { status: resumeTo, hold_reason: null, held_at: null, held_by: null }
    historyAction = 'Resumed'
    details = `Work order ${wo.wo_number} resumed as ${resumeTo}.`
  } else {
    if (!caps.canCancel) return NextResponse.json({ error: caps.cancelBlockedReason ?? 'This work order can no longer be cancelled.' }, { status: 409 })
    if (!reason) return NextResponse.json({ error: 'Reason for Cancellation is required.' }, { status: 400 })
    if (['Customer Shortage', 'Stock Order'].includes(String(wo.source_type))) {
      const { data: cancelled, error: cancelError } = await service.rpc('cancel_source_linked_work_order', {
        p_wo_id: id, p_reason: reason, p_actor: user.id,
      })
      if (cancelError) return NextResponse.json({ error: cancelError.message }, { status: 409 })
      if (!cancelled?.already_cancelled) await recordWoEvent(service, {
        woId: id, userId: user.id, action: 'Cancelled', reason,
        details: `Source-linked work order ${wo.wo_number} cancelled.`,
      })
      return NextResponse.json({ workOrder: cancelled })
    }
    patch = { status: 'Cancelled', cancel_reason: reason, cancelled_at: now, cancelled_by: user.id }
    historyAction = 'Cancelled'
    details = `Work order ${wo.wo_number} cancelled.`
  }

  const { data, error } = await service
    .from('work_orders')
    .update({ ...patch, updated_by: user.id })
    .eq('id', id)
    .eq('status', wo.status)
    .select()
    .maybeSingle()

  if (error) {
    if (/hold_reason|held_at|held_by|cancel_reason|cancelled_at|cancelled_by/i.test(error.message)) {
      return NextResponse.json({ error: WO_SETUP_HINT }, { status: 400 })
    }
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  if (!data) {
    return NextResponse.json({ error: 'The work order status changed in the meantime, so nothing was saved. Reload and try again.' }, { status: 409 })
  }

  await recordWoEvent(service, {
    woId: id,
    userId: user.id,
    action: historyAction,
    reason: reason || null,
    details,
  })
  return NextResponse.json({ workOrder: data })
}
