import { NextResponse } from 'next/server'
import { requireStoresAccess } from '@/lib/stores/access'
import { getServiceClient, getSessionUser } from '@/lib/qc/raw-material-testing-server'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SETUP_HINT = 'Correct Issue needs database script 169 to be run first. Nothing was changed.'
const ALLOWED_BODY_KEYS = new Set(['request_id', 'expected_version', 'issue_date', 'reason', 'selections'])
const ALLOWED_SELECTION_KEYS = new Set(['inventory_item_id', 'stock_source_id'])

const isRealDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const d = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value
}

/**
 * POST /api/stores/issue-requests/[woId]/correct
 * Correct Issue: only the source of each material line and the Issue Date can change. Work Order, Items, Issued Qty and UOM
 * are read from the saved issue by the database function; any attempt to send them is rejected here.
 * Stores access is rechecked on every save. The dependency boundary, validation, reservation reassignment and History are
 * all decided inside one locked database transaction (stores_correct_wo_issue).
 */
export async function POST(req: Request, { params }: { params: Promise<{ woId: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const denied = await requireStoresAccess(service, user.id)
  if (denied) return denied

  const { woId } = await params
  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid request. Nothing was changed.' }, { status: 400 })
  }

  const forbidden = Object.keys(body).filter(k => !ALLOWED_BODY_KEYS.has(k))
  if (forbidden.length > 0) {
    return NextResponse.json(
      { error: 'Only the source and the Issue Date can be corrected. Work Order, material, issued quantity and UOM are locked. Nothing was changed.' },
      { status: 400 },
    )
  }

  const requestId = typeof body.request_id === 'string' ? body.request_id : ''
  const issueDate = typeof body.issue_date === 'string' ? body.issue_date : ''
  const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
  const expectedVersion = Number(body.expected_version)
  const selections: unknown = body.selections

  if (!UUID.test(woId) || !UUID.test(requestId)) return NextResponse.json({ error: 'Invalid request. Nothing was changed.' }, { status: 400 })
  if (!Number.isInteger(expectedVersion) || expectedVersion < 0) return NextResponse.json({ error: 'Invalid request. Nothing was changed.' }, { status: 400 })
  if (!isRealDate(issueDate)) return NextResponse.json({ error: 'Enter a valid Issue Date. Nothing was changed.' }, { status: 400 })
  if (!reason) return NextResponse.json({ error: 'Correction Reason is required. Nothing was changed.' }, { status: 400 })
  if (reason.length > 1000) return NextResponse.json({ error: 'Correction Reason is too long (maximum 1000 characters). Nothing was changed.' }, { status: 400 })
  if (!Array.isArray(selections) || selections.length === 0) {
    return NextResponse.json({ error: 'A source is required for every material line. Nothing was changed.' }, { status: 400 })
  }
  for (const s of selections) {
    if (
      !s ||
      typeof s !== 'object' ||
      Object.keys(s).some(k => !ALLOWED_SELECTION_KEYS.has(k)) ||
      !UUID.test(String((s as any).inventory_item_id ?? '')) ||
      !UUID.test(String((s as any).stock_source_id ?? ''))
    ) {
      return NextResponse.json(
        { error: 'Only the source can be changed on a material line. Material, quantity and UOM are locked. Nothing was changed.' },
        { status: 400 },
      )
    }
  }

  const { data: profile } = await service.from('profiles').select('name').eq('id', user.id).maybeSingle()
  const userName = profile?.name || user.email || null

  // Once additional material has been issued on top of the original issue, the original issue is view-only.
  // If script 189 has not been run the lookup errors and correction behaves exactly as before.
  const { data: addlLines, error: addlError } = await service
    .from('stores_wo_issue_lines')
    .select('id, stores_wo_issues!inner(work_order_id)')
    .eq('stores_wo_issues.work_order_id', woId)
    .not('additional_request_id', 'is', null)
    .limit(1)
  if (!addlError && (addlLines ?? []).length > 0) {
    return NextResponse.json(
      { error: 'Additional material has been issued against this Work Order, so the original issue can no longer be corrected. Nothing was changed.' },
      { status: 409 },
    )
  }

  const { data, error } = await service.rpc('stores_correct_wo_issue', {
    p_work_order_id: woId,
    p_request_id: requestId,
    p_expected_version: expectedVersion,
    p_issue_date: issueDate,
    p_selections: (selections as any[]).map(s => ({ inventory_item_id: s.inventory_item_id, stock_source_id: s.stock_source_id })),
    p_reason: reason,
    p_user_id: user.id,
    p_user_name: userName,
  })

  if (error) {
    if (/stores_correct_wo_issue|could not find the function|stores_wo_issue_corrections|correction_version|schema cache/i.test(error.message)) {
      return NextResponse.json({ error: SETUP_HINT, setup_required: true }, { status: 500 })
    }
    if (/inventory_material_returns/i.test(error.message)) {
      return NextResponse.json(
        { error: 'Correction is blocked because the Production return dependency check could not be completed. Nothing was changed.', code: 'DEPENDENCY_UNAVAILABLE' },
        { status: 409 },
      )
    }
    const code = /^(STALE_EDITOR|DEPENDENCY|NO_CHANGE):/.exec(error.message)?.[1] ?? null
    return NextResponse.json(
      { error: error.message.replace(/^(STALE_EDITOR|DEPENDENCY|NO_CHANGE):\s*/, ''), code },
      { status: 409 },
    )
  }

  return NextResponse.json({ ok: true, result: data })
}
