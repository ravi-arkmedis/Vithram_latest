import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { evaluateShortClose, loadWoExecution, syncWoDerived } from '@/lib/wo-execution'
import { recordWoEvent } from '@/lib/work-order-history'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SETUP_HINT = 'Close Without Replacement needs database script 193_wo_short_close_without_replacement.sql to be run first.'

// POST /api/work-orders/[id]/close-short — Close Without Replacement.
//   body: { reason, expected_status, expected_lines: [{ grn_line_item_id, qty }] }
// Everything is rechecked here and again inside one locked database transaction. Any failure changes nothing.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'Invalid Work Order id.' }, { status: 400 })

  const body = await request.json().catch(() => ({}))
  const reason = String(body?.reason ?? '').trim()
  const expectedStatus = String(body?.expected_status ?? '').trim()
  const expectedLines: Array<{ grn_line_item_id: string; qty: number }> = Array.isArray(body?.expected_lines)
    ? body.expected_lines.map((l: any) => ({ grn_line_item_id: String(l?.grn_line_item_id ?? ''), qty: Number(l?.qty) }))
    : []

  if (!reason) return NextResponse.json({ error: 'Enter the Reason. Nothing was closed.' }, { status: 400 })
  if (expectedLines.length === 0 || expectedLines.some(l => !UUID_RE.test(l.grn_line_item_id) || !(l.qty > 0))) {
    return NextResponse.json({ error: 'The confirmation is incomplete. Reopen it and try again. Nothing was closed.' }, { status: 400 })
  }

  const service = getServiceClient()
  const { data: wo, error } = await service.from('work_orders').select('*').eq('id', id).single()
  if (error || !wo) return NextResponse.json({ error: error?.message ?? 'Work Order not found.' }, { status: 404 })

  if (wo.short_closed === true) {
    return NextResponse.json({ error: 'This Work Order has already been closed without replacement. Nothing was changed.' }, { status: 409 })
  }

  let execution
  try {
    execution = await loadWoExecution(service, wo)
  } catch (e: any) {
    return NextResponse.json({ error: `Could not verify the Work Order progress: ${e?.message ?? 'unknown error'}. Nothing was closed.` }, { status: 500 })
  }
  const synced = await syncWoDerived(service, wo, execution)
  const current = { ...wo, status: synced.status, completed_qty: synced.completed_qty }

  if (expectedStatus && expectedStatus.toLowerCase() !== String(current.status ?? '').trim().toLowerCase()) {
    return NextResponse.json({ error: `The Work Order status is now ${current.status}. Reopen the confirmation and try again. Nothing was closed.` }, { status: 409 })
  }

  const check = evaluateShortClose(current, execution)
  if (!check.allowed) {
    return NextResponse.json({ error: `${check.blockers[0]} Nothing was closed.`, blockers: check.blockers }, { status: 409 })
  }

  const sameNeeds =
    execution.replacement_needs.length === expectedLines.length &&
    expectedLines.every(l =>
      execution.replacement_needs.some(n => n.grn_line_item_id === l.grn_line_item_id && Math.abs(n.qty - l.qty) < 0.0005),
    )
  if (!sameNeeds) {
    return NextResponse.json({ error: 'The outstanding replacement needs changed after the confirmation was opened. Reopen it and try again. Nothing was closed.' }, { status: 409 })
  }

  const { data, error: rpcError } = await service.rpc('wo_close_without_replacement', {
    p_wo_id: id,
    p_user_id: user.id,
    p_reason: reason,
    p_expected_status: String(current.status ?? ''),
    p_completed_qty: execution.completed_qty,
    p_expected_lines: expectedLines,
  })
  if (rpcError) {
    const missing = rpcError.code === 'PGRST202' || rpcError.code === '42883' || /could not find the function|does not exist/i.test(rpcError.message)
    return NextResponse.json({ error: missing ? SETUP_HINT : rpcError.message }, { status: missing ? 500 : 409 })
  }

  const closedShort = Number((data as any)?.closed_short_qty ?? 0)
  const details = [
    `WO Qty: ${execution.wo_qty}`,
    `Completed Qty: ${execution.completed_qty}`,
    `Closed Short Qty: ${closedShort}`,
    `Reason: ${reason}`,
    'Replacement needs closed:',
    ...execution.replacement_needs.map(n => `${n.source_jo_number ?? '-'} / ${n.grn_number ?? '-'} — ${n.qty}`),
  ].join('\n')
  const historyError = await recordWoEvent(service, {
    woId: id,
    userId: user.id,
    action: 'Close Without Replacement',
    details,
  })

  return NextResponse.json({ ok: true, closed_short_qty: closedShort, historyWarning: historyError ?? undefined })
}
