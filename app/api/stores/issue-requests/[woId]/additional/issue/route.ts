import { NextResponse } from 'next/server'
import { requireStoresAccess } from '@/lib/stores/access'
import { getServiceClient, getSessionUser } from '@/lib/qc/raw-material-testing-server'
import { ADDL_SETUP_HINT, ADDL_UUID, isAddlSetupMissing, splitAddlError } from '@/lib/wo-additional-material'

const isRealDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const d = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value
}

/**
 * POST /api/stores/issue-requests/[woId]/additional/issue
 * Confirm Issue & Reserve for ONE pending additional material request: the FULL requested quantity of every line,
 * one source per line, in a single locked database transaction. Quantities are never taken from this request; the
 * database function rechecks the request state, version, Heat rule, sources and dates, then saves everything or nothing.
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
  const issueKey = typeof body?.issue_key === 'string' ? body.issue_key : ''
  const issueDate = typeof body?.issue_date === 'string' ? body.issue_date : ''
  const version = Number(body?.version)
  const selections: unknown = body?.selections

  if (!ADDL_UUID.test(woId) || !ADDL_UUID.test(requestId) || !ADDL_UUID.test(issueKey) || !Number.isInteger(version)) {
    return NextResponse.json({ error: 'Invalid request. Nothing was issued.' }, { status: 400 })
  }
  if (!isRealDate(issueDate)) return NextResponse.json({ error: 'Enter a valid Issue Date. Nothing was issued.' }, { status: 400 })
  if (
    !Array.isArray(selections) ||
    selections.length === 0 ||
    selections.some(s => !s || !ADDL_UUID.test(String((s as any).inventory_item_id ?? '')) || !ADDL_UUID.test(String((s as any).stock_source_id ?? '')))
  ) {
    return NextResponse.json({ error: 'Select a source for every material line. Nothing was issued.' }, { status: 400 })
  }

  const { data: profile } = await service.from('profiles').select('name').eq('id', user.id).maybeSingle()
  const { data, error } = await service.rpc('stores_confirm_wo_additional_issue', {
    p_work_order_id: woId,
    p_request_id: requestId,
    p_expected_version: version,
    p_issue_key: issueKey,
    p_issue_date: issueDate,
    p_selections: (selections as any[]).map(s => ({ inventory_item_id: s.inventory_item_id, stock_source_id: s.stock_source_id })),
    p_user_id: user.id,
    p_user_name: profile?.name || user.email || null,
  })

  if (error) {
    if (isAddlSetupMissing(error)) return NextResponse.json({ error: ADDL_SETUP_HINT.replace('saved', 'issued'), setup_required: true }, { status: 500 })
    const e = splitAddlError(error.message)
    return NextResponse.json({ error: e.text, code: e.code }, { status: 409 })
  }
  return NextResponse.json({ ok: true, result: data })
}
