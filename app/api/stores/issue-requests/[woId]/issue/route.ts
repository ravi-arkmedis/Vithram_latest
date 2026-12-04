import { NextResponse } from 'next/server'
import { requireStoresAccess } from '@/lib/stores/access'
import { getServiceClient, getSessionUser } from '@/lib/qc/raw-material-testing-server'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ISSUE_SETUP_HINT = 'Confirm Issue & Reserve needs database script 168 to be run first. Nothing was issued.'

const isRealDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const d = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value
}

/**
 * POST /api/stores/issue-requests/[woId]/issue
 * Confirm Issue & Reserve: ONE full physical issue of every planned material of the Work Order, one source per line.
 * The database function rechecks the current plan, the Issue Date and every source in a single transaction and saves
 * the issue and all reservations together, or nothing. Quantities are never taken from this request.
 */
export async function POST(req: Request, { params }: { params: Promise<{ woId: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const denied = await requireStoresAccess(service, user.id)
  if (denied) return denied

  const { woId } = await params
  const body = await req.json().catch(() => ({}))
  const requestId = typeof body?.request_id === 'string' ? body.request_id : ''
  const issueDate = typeof body?.issue_date === 'string' ? body.issue_date : ''
  const amendmentNo = Number(body?.amendment_no)
  const selections: unknown = body?.selections

  if (!UUID.test(woId) || !UUID.test(requestId)) return NextResponse.json({ error: 'Invalid request. Nothing was issued.' }, { status: 400 })
  if (!isRealDate(issueDate)) return NextResponse.json({ error: 'Enter a valid Issue Date. Nothing was issued.' }, { status: 400 })
  if (!Number.isInteger(amendmentNo) || amendmentNo < 0) return NextResponse.json({ error: 'Invalid request. Nothing was issued.' }, { status: 400 })
  if (
    !Array.isArray(selections) ||
    selections.length === 0 ||
    selections.some(s => !s || !UUID.test(String((s as any).inventory_item_id ?? '')) || !UUID.test(String((s as any).stock_source_id ?? '')))
  ) {
    return NextResponse.json({ error: 'Select a source for every material line. Nothing was issued.' }, { status: 400 })
  }

  const { data: profile } = await service.from('profiles').select('name').eq('id', user.id).maybeSingle()
  const userName = profile?.name || user.email || null

  const { data, error } = await service.rpc('stores_confirm_wo_issue', {
    p_work_order_id: woId,
    p_request_id: requestId,
    p_issue_date: issueDate,
    p_expected_amendment: amendmentNo,
    p_selections: (selections as any[]).map(s => ({ inventory_item_id: s.inventory_item_id, stock_source_id: s.stock_source_id })),
    p_user_id: user.id,
    p_user_name: userName,
  })

  if (error) {
    if (/stores_confirm_wo_issue|could not find the function|stores_wo_issues|does not exist|schema cache/i.test(error.message)) {
      return NextResponse.json({ error: ISSUE_SETUP_HINT, setup_required: true }, { status: 500 })
    }
    const code = /^(ALREADY_FULFILLED|STALE_PLAN):/.exec(error.message)?.[1] ?? null
    return NextResponse.json(
      { error: error.message.replace(/^(ALREADY_FULFILLED|STALE_PLAN):\s*/, ''), code },
      { status: 409 },
    )
  }

  return NextResponse.json({ ok: true, result: data })
}
