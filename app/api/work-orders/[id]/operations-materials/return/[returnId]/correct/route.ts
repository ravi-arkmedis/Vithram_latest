import { NextResponse } from 'next/server'
import { requireWorkOrderOperationsAccess } from '@/lib/work-orders/operations-access'
import { getServiceClient, getSessionUser } from '@/lib/qc/raw-material-testing-server'
import { getUomDecimals, validateQuantity } from '@/lib/inventory/stock-rules'
import { loadProductionReturns } from '@/lib/stores/production-returns'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const ERROR_CODE = /^(NOT_FOUND|STATUS|STALE|CONNECTION|DATE|QUANTITY|KEY):\s*/

const istToday = () => new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10)

function isRealDate(value: string) {
  if (!ISO_DATE.test(value)) return false
  const d = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value
}

/**
 * POST /api/work-orders/[id]/operations-materials/return/[returnId]/correct
 * Production resubmits ONE saved return that Stores sent back for correction (Sent Back for Correction -> Awaiting Stores).
 * Only { quantity, return_date, request_key } and the values the popup opened with (used only to detect change) are read from the
 * caller. The Work Order, issue, Item, Heat source, GRN, UOM, Issue Date and returnable limit always come from the saved records. The
 * database function rechecks everything in one locked transaction and saves the corrected Qty / date, the status change, the
 * History event and the pending-quantity protection together, or nothing. No stock, reservation or Stock History is touched.
 * A repeated request_key returns the saved result and saves nothing.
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
  const returnDate = typeof body?.return_date === 'string' ? body.return_date.trim() : ''
  const requestKey = typeof body?.request_key === 'string' ? body.request_key.trim() : ''
  const expectedVersion = Number(body?.expected_version)
  const expectedQuantity = Number(body?.expected_quantity)
  const expectedDate = typeof body?.expected_return_date === 'string' ? body.expected_return_date.trim() : ''
  const expectedSentBackAt = typeof body?.expected_sent_back_at === 'string' ? body.expected_sent_back_at.trim() : ''

  if (requestKey.length < 8 || requestKey.length > 100) {
    return NextResponse.json({ error: 'A valid request key is required.' }, { status: 400 })
  }
  if (!isRealDate(returnDate)) {
    return NextResponse.json({ error: 'Return Date is required and must be a valid date.', code: 'DATE' }, { status: 400 })
  }
  if (
    !Number.isInteger(expectedVersion) ||
    !Number.isFinite(expectedQuantity) ||
    !isRealDate(expectedDate) ||
    !expectedSentBackAt ||
    Number.isNaN(new Date(expectedSentBackAt).getTime())
  ) {
    return NextResponse.json(
      { error: 'The entry shown in the popup could not be matched to the saved return. Reload and try again.', code: 'STALE' },
      { status: 409 },
    )
  }

  // The same saved return Stores reads. The UOM (and therefore the allowed precision) comes from the original issue.
  let row
  try {
    row = (await loadProductionReturns(service, returnId))[0]
  } catch (e) {
    return NextResponse.json({ error: `The saved return could not be read: ${e instanceof Error ? e.message : 'unknown error'}` }, { status: 500 })
  }
  if (!row) return NextResponse.json({ error: 'This return was not found on this work order.', code: 'NOT_FOUND' }, { status: 404 })
  if (!row.source_available || !row.uom) {
    return NextResponse.json(
      { error: 'The original issue, Heat source or Item of this return could not be read, so it cannot be resubmitted. Nothing was saved.', code: 'CONNECTION' },
      { status: 409 },
    )
  }

  const check = validateQuantity(body?.quantity, getUomDecimals(row.uom, null), 'Return Qty', row.uom)
  if (!check.ok) return NextResponse.json({ error: check.error, code: 'QUANTITY' }, { status: 400 })
  if (check.value <= 0) {
    return NextResponse.json({ error: 'Return Qty must be greater than zero.', code: 'QUANTITY' }, { status: 400 })
  }
  if (returnDate > istToday()) {
    return NextResponse.json({ error: 'Return Date cannot be in the future.', code: 'DATE' }, { status: 400 })
  }

  const { data: profile, error: profileError } = await service.from('profiles').select('name').eq('id', user.id).maybeSingle()
  if (profileError) {
    return NextResponse.json({ error: 'The resubmitting user could not be identified. Nothing was saved.' }, { status: 500 })
  }
  const userName = profile?.name || user.email || null

  const { data, error } = await service.rpc('production_resubmit_material_return', {
    p_work_order_id: id,
    p_return_id: returnId,
    p_qty: check.value,
    p_return_date: returnDate,
    p_request_key: requestKey,
    p_expected_version: expectedVersion,
    p_expected_quantity: expectedQuantity,
    p_expected_return_date: expectedDate,
    p_expected_sent_back_at: expectedSentBackAt,
    p_user_id: user.id,
    p_user_name: userName,
  })

  if (error) {
    if (/production_resubmit_material_return|could not find the function/i.test(error.message)) {
      return NextResponse.json(
        { error: 'Correct Return needs database script 173 to be run first (scripts/173_production_resubmit_material_return.sql).' },
        { status: 500 },
      )
    }
    const code = ERROR_CODE.exec(error.message)?.[1] ?? null
    const message = error.message.replace(ERROR_CODE, '')
    const status = code === 'NOT_FOUND' ? 404 : code ? 409 : 500
    return NextResponse.json({ error: message, code }, { status })
  }

  return NextResponse.json(
    { ok: true, already_resubmitted: data?.already_resubmitted === true, return: data },
    { status: data?.already_resubmitted ? 200 : 201 },
  )
}
