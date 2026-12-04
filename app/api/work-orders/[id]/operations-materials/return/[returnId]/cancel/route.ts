import { NextResponse } from 'next/server'
import { requireWorkOrderOperationsAccess } from '@/lib/work-orders/operations-access'
import { getServiceClient, getSessionUser } from '@/lib/qc/raw-material-testing-server'
import { loadProductionReturns } from '@/lib/stores/production-returns'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const ERROR_CODE = /^(NOT_FOUND|STATUS|STALE|CONNECTION|REASON|KEY):\s*/

// The popup sends the screen status; the database function compares it with the raw saved status.
const RAW_STATUS: Record<string, string> = {
  'Awaiting Stores': 'Submitted',
  'Sent Back for Correction': 'Sent Back for Correction',
}

function isRealDate(value: string) {
  if (!ISO_DATE.test(value)) return false
  const d = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value
}

/**
 * POST /api/work-orders/[id]/operations-materials/return/[returnId]/cancel
 * Production cancels ONE saved return that is still Awaiting Stores or Sent Back for Correction.
 * Only { reason, request_key } and the values the popup opened with (used only to detect change) are read from the caller. The Work
 * Order, issue, Item, Heat source and quantity always come from the saved records. The database function rechecks everything in
 * one locked transaction and saves the Cancelled status, reason, user, time and the History event together, or nothing. No stock,
 * reservation or Stock History is touched. A repeated request_key returns the saved result and saves nothing.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string; returnId: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const denied = await requireWorkOrderOperationsAccess(service, user.id)
  if (denied) return denied

  const { id, returnId } = await params
  if (!UUID.test(id) || !UUID.test(returnId)) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  const body = await req.json().catch(() => ({}))
  const reason = typeof body?.reason === 'string' ? body.reason.trim() : ''
  const requestKey = typeof body?.request_key === 'string' ? body.request_key.trim() : ''
  const expectedStatus = typeof body?.expected_status === 'string' ? (RAW_STATUS[body.expected_status] ?? '') : ''
  const expectedVersion = Number(body?.expected_version)
  const expectedQuantity = Number(body?.expected_quantity)
  const expectedDate = typeof body?.expected_return_date === 'string' ? body.expected_return_date.trim() : ''
  const expectedSentBackAt = typeof body?.expected_sent_back_at === 'string' && body.expected_sent_back_at.trim() ? body.expected_sent_back_at.trim() : null

  if (requestKey.length < 8 || requestKey.length > 100) {
    return NextResponse.json({ error: 'A valid request key is required.' }, { status: 400 })
  }
  if (!reason) return NextResponse.json({ error: 'A Cancellation Reason is required.', code: 'REASON' }, { status: 400 })
  if (reason.length > 1000) {
    return NextResponse.json({ error: 'The Cancellation Reason is longer than 1000 characters.', code: 'REASON' }, { status: 400 })
  }
  if (
    !expectedStatus ||
    !Number.isInteger(expectedVersion) ||
    !Number.isFinite(expectedQuantity) ||
    !isRealDate(expectedDate) ||
    (expectedSentBackAt !== null && Number.isNaN(new Date(expectedSentBackAt).getTime()))
  ) {
    return NextResponse.json(
      { error: 'The entry shown in the popup could not be matched to the saved return. Reload and try again.', code: 'STALE' },
      { status: 409 },
    )
  }

  // The same saved return Stores reads; only used here to confirm it exists and to refuse an unreadable source before saving.
  let row
  try {
    row = (await loadProductionReturns(service, returnId))[0]
  } catch (e) {
    return NextResponse.json({ error: `The saved return could not be read: ${e instanceof Error ? e.message : 'unknown error'}` }, { status: 500 })
  }
  if (!row) return NextResponse.json({ error: 'This return was not found on this work order.', code: 'NOT_FOUND' }, { status: 404 })

  const { data: profile, error: profileError } = await service.from('profiles').select('name').eq('id', user.id).maybeSingle()
  if (profileError) {
    return NextResponse.json({ error: 'The cancelling user could not be identified. Nothing was saved.' }, { status: 500 })
  }
  const userName = profile?.name || user.email || null

  const { data, error } = await service.rpc('production_cancel_material_return', {
    p_work_order_id: id,
    p_return_id: returnId,
    p_reason: reason,
    p_request_key: requestKey,
    p_expected_status: expectedStatus,
    p_expected_version: expectedVersion,
    p_expected_quantity: expectedQuantity,
    p_expected_return_date: expectedDate,
    p_expected_sent_back_at: expectedSentBackAt,
    p_user_id: user.id,
    p_user_name: userName,
  })

  if (error) {
    if (/production_cancel_material_return|could not find the function/i.test(error.message)) {
      return NextResponse.json(
        { error: 'Cancel Return needs database script 174 to be run first (scripts/174_production_cancel_material_return.sql).' },
        { status: 500 },
      )
    }
    const code = ERROR_CODE.exec(error.message)?.[1] ?? null
    const message = error.message.replace(ERROR_CODE, '')
    const status = code === 'NOT_FOUND' ? 404 : code ? 409 : 500
    return NextResponse.json({ error: message, code }, { status })
  }

  return NextResponse.json(
    { ok: true, already_cancelled: data?.already_cancelled === true, return: data },
    { status: data?.already_cancelled ? 200 : 201 },
  )
}
