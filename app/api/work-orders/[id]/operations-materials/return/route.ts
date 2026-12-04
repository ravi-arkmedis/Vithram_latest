import { NextResponse } from 'next/server'
import { requireWorkOrderOperationsAccess } from '@/lib/work-orders/operations-access'
import { getServiceClient, getSessionUser, isMissingObject } from '@/lib/qc/raw-material-testing-server'
import { getUomDecimals, validateQuantity } from '@/lib/inventory/stock-rules'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const ERROR_CODE = /^(NOT_FOUND|CONNECTION|DATE|QUANTITY|KEY):\s*/

const istToday = () => new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10)

function isRealDate(value: string) {
  if (!ISO_DATE.test(value)) return false
  const d = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value
}

/**
 * POST /api/work-orders/[id]/operations-materials/return
 * Production submits ONE unused-material return against ONE saved Stores issue line of this Work Order.
 * Only { issue_line_id, quantity, return_date, request_key } are read from the caller. The Work Order, Item, Heat source, GRN, UOM,
 * Issue Date and returnable limit always come from the saved records, so a changed or invented source in the request is ignored or
 * rejected. The database function rechecks everything in one locked transaction and saves the return, its submission History and the
 * pending-quantity protection together, or nothing. No stock, reservation or Stock History is touched. A repeated request_key returns
 * the saved result and saves nothing.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const denied = await requireWorkOrderOperationsAccess(service, user.id)
  if (denied) return denied

  const { id } = await params
  if (!UUID.test(id)) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  const body = await req.json().catch(() => ({}))
  const issueLineId = typeof body?.issue_line_id === 'string' ? body.issue_line_id : ''
  const returnDate = typeof body?.return_date === 'string' ? body.return_date.trim() : ''
  const requestKey = typeof body?.request_key === 'string' ? body.request_key.trim() : ''

  if (!UUID.test(issueLineId)) {
    return NextResponse.json({ error: 'Choose an issued material line. Planned-only rows cannot be returned.', code: 'NOT_FOUND' }, { status: 400 })
  }
  if (requestKey.length < 8 || requestKey.length > 100) {
    return NextResponse.json({ error: 'A valid request key is required.' }, { status: 400 })
  }
  if (!isRealDate(returnDate)) {
    return NextResponse.json({ error: 'Return Date is required and must be a valid date.', code: 'DATE' }, { status: 400 })
  }

  // The saved issue line decides the UOM (and therefore the allowed precision) and the Issue Date.
  const { data: line, error: lineError } = await service
    .from('stores_wo_issue_lines')
    .select('id, issue_id, uom')
    .eq('id', issueLineId)
    .maybeSingle()
  if (lineError) {
    return NextResponse.json(
      {
        error: isMissingObject(lineError)
          ? 'Stores issues are not set up yet (database script 168 has not been run).'
          : `The saved issue line could not be read: ${lineError.message}`,
      },
      { status: 500 },
    )
  }
  if (!line) {
    return NextResponse.json({ error: 'This issued material line was not found.', code: 'NOT_FOUND' }, { status: 404 })
  }

  const { data: header, error: headerError } = await service
    .from('stores_wo_issues')
    .select('id, work_order_id, issue_date')
    .eq('id', line.issue_id)
    .maybeSingle()
  if (headerError) {
    return NextResponse.json({ error: `The saved Stores issue could not be read: ${headerError.message}` }, { status: 500 })
  }
  if (!header || header.work_order_id !== id) {
    return NextResponse.json({ error: 'This issued material line was not found on this work order.', code: 'NOT_FOUND' }, { status: 404 })
  }

  const check = validateQuantity(body?.quantity, getUomDecimals(line.uom, null), 'Return Qty', line.uom)
  if (!check.ok) return NextResponse.json({ error: check.error, code: 'QUANTITY' }, { status: 400 })
  if (check.value <= 0) {
    return NextResponse.json({ error: 'Return Qty must be greater than zero.', code: 'QUANTITY' }, { status: 400 })
  }

  if (returnDate > istToday()) {
    return NextResponse.json({ error: 'Return Date cannot be in the future.', code: 'DATE' }, { status: 400 })
  }
  if (header.issue_date && returnDate < String(header.issue_date).slice(0, 10)) {
    return NextResponse.json({ error: 'Return Date cannot be earlier than the Issue Date.', code: 'DATE' }, { status: 400 })
  }

  const { data: profile, error: profileError } = await service.from('profiles').select('name').eq('id', user.id).maybeSingle()
  if (profileError) {
    return NextResponse.json({ error: 'The submitting user could not be identified. Nothing was saved.' }, { status: 500 })
  }
  const userName = profile?.name || user.email || null

  const { data, error } = await service.rpc('production_submit_material_return', {
    p_work_order_id: id,
    p_issue_line_id: issueLineId,
    p_qty: check.value,
    p_return_date: returnDate,
    p_request_key: requestKey,
    p_user_id: user.id,
    p_user_name: userName,
  })

  if (error) {
    if (/production_submit_material_return|could not find the function/i.test(error.message)) {
      return NextResponse.json(
        { error: 'Return Unused Material needs database script 172 to be run first (scripts/172_production_submit_material_return.sql).' },
        { status: 500 },
      )
    }
    const code = ERROR_CODE.exec(error.message)?.[1] ?? null
    const message = error.message.replace(ERROR_CODE, '')
    const status = code === 'NOT_FOUND' ? 404 : code ? 409 : 500
    return NextResponse.json({ error: message, code }, { status })
  }

  return NextResponse.json({ ok: true, already_submitted: data?.already_submitted === true, return: data }, { status: data?.already_submitted ? 200 : 201 })
}

/**
 * GET /api/work-orders/[id]/operations-materials/return?request_key=...
 * Read-only. After a lost response, finds the return saved for that submission (if any) so the screen never has to guess or retry blindly.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const denied = await requireWorkOrderOperationsAccess(service, user.id)
  if (denied) return denied

  const { id } = await params
  if (!UUID.test(id)) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  const requestKey = (new URL(req.url).searchParams.get('request_key') ?? '').trim()
  if (requestKey.length < 8 || requestKey.length > 100) {
    return NextResponse.json({ error: 'A valid request key is required.' }, { status: 400 })
  }

  const { data, error } = await service
    .from('inventory_material_returns')
    .select('id, issue_id, quantity, status, submitted_by_name, submitted_at, return_date')
    .eq('request_key', requestKey)
    .eq('work_order_id', id)
    .maybeSingle()
  if (error) return NextResponse.json({ error: `The saved return could not be read: ${error.message}` }, { status: 500 })
  if (!data) return NextResponse.json({ found: false })

  return NextResponse.json({
    found: true,
    return: { ...data, quantity: Number(data.quantity), status: data.status === 'Submitted' ? 'Awaiting Stores' : data.status },
  })
}
