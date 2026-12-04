import { NextResponse } from 'next/server'
import { requireWorkOrderOperationsAccess } from '@/lib/work-orders/operations-access'
import { getServiceClient, getSessionUser } from '@/lib/qc/raw-material-testing-server'
import { validateRequestBody } from '@/lib/wo-additional-material-server'
import {
  ADDL_SETUP_HINT,
  ADDL_UUID,
  isAddlSetupMissing,
  loadAdditionalRequests,
  splitAddlError,
} from '@/lib/wo-additional-material'

const norm = (s: unknown) => String(s ?? '').trim().toLowerCase()
const REQUESTABLE = ['released', 'in process']

/**
 * GET /api/work-orders/[id]/additional-material-requests
 * Strictly read-only. Everything the Production "Additional Material Requests" section needs: whether a request can be
 * raised right now (and why not), the saved plan lines to pick from, the outstanding Replacement Required entries and
 * every saved request with its lines, issued lines and history. Nothing is created, reserved or issued here.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const service = getServiceClient()
  const denied = await requireWorkOrderOperationsAccess(service, user.id)
  if (denied) return denied

  const { id } = await params
  if (!ADDL_UUID.test(id)) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  const { data: wo, error: woError } = await service.from('work_orders').select('id, status, raw_materials').eq('id', id).maybeSingle()
  if (woError) return NextResponse.json({ error: `The Work Order could not be read: ${woError.message}` }, { status: 500 })
  if (!wo) return NextResponse.json({ error: 'Work Order not found.' }, { status: 404 })

  const { data: issue, error: issueError } = await service.from('stores_wo_issues').select('id').eq('work_order_id', id).maybeSingle()
  const issueUnreadable = !!issueError
  const originalIssued = !!issue

  const loaded = await loadAdditionalRequests(service, id)
  if (loaded.setup_required) {
    return NextResponse.json({ setup_required: true, message: ADDL_SETUP_HINT })
  }
  if (loaded.error) return NextResponse.json({ error: loaded.error }, { status: 500 })

  const plan = (Array.isArray(wo.raw_materials) ? (wo.raw_materials as Record<string, any>[]) : [])
    .filter(m => m.inventory_item_id && String(m.uom ?? '').trim())
    .map(m => ({
      inventory_item_id: String(m.inventory_item_id),
      item_code: (m.item_code as string | null) ?? null,
      item_name: (m.item_name as string | null) ?? null,
      planned_qty: m.planned_qty === null || m.planned_qty === undefined ? null : Number(m.planned_qty),
      uom: String(m.uom).trim(),
    }))

  const { data: replacements, error: replError } = await service.rpc('wo_addl_outstanding_replacements', { p_work_order_id: id })
  if (replError && isAddlSetupMissing(replError)) return NextResponse.json({ setup_required: true, message: ADDL_SETUP_HINT })

  const pending = loaded.requests.find(r => r.status === 'Pending') ?? null
  let blocker: string | null = null
  if (!REQUESTABLE.includes(norm(wo.status))) {
    blocker = `Additional material cannot be requested while the Work Order is ${wo.status ?? 'Draft'}.`
  } else if (issueUnreadable) {
    blocker = 'The original Stores issue could not be read.'
  } else if (!originalIssued) {
    blocker = 'Stores has not confirmed the original material issue yet.'
  } else if (pending) {
    blocker = 'A request is already pending with Stores. Edit or cancel it before raising another.'
  }

  return NextResponse.json({
    setup_required: false,
    wo_status: wo.status ?? null,
    can_request: blocker === null,
    blocker,
    plan,
    replacements_error: replError ? `Replacement Required entries could not be read: ${replError.message}` : null,
    replacements: (replacements ?? []).map((r: Record<string, any>) => ({
      grn_line_item_id: r.grn_line_item_id as string,
      grn_number: (r.grn_number as string | null) ?? null,
      jo_number: (r.jo_number as string | null) ?? null,
      non_reusable_qty: Number(r.non_reusable_qty),
    })),
    requests: loaded.requests,
  })
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const service = getServiceClient()
  const denied = await requireWorkOrderOperationsAccess(service, user.id)
  if (denied) return denied

  const { id } = await params
  const body = await req.json().catch(() => ({}))
  const requestKey = typeof body?.request_key === 'string' ? body.request_key : ''
  if (!ADDL_UUID.test(id) || !ADDL_UUID.test(requestKey)) return NextResponse.json({ error: 'Invalid request. Nothing was saved.' }, { status: 400 })

  const checked = await validateRequestBody(service, id, body)
  if ('error' in checked) return NextResponse.json({ error: `${checked.error} Nothing was saved.` }, { status: 400 })

  const { data: profile } = await service.from('profiles').select('name').eq('id', user.id).maybeSingle()
  const { data, error } = await service.rpc('wo_addl_request_create', {
    p_work_order_id: id,
    p_request_key: requestKey,
    p_purpose: checked.purpose,
    p_replacement_line_id: checked.replacementLineId,
    p_reason: checked.reason,
    p_lines: checked.lines,
    p_user_id: user.id,
    p_user_name: profile?.name || user.email || null,
  })
  if (error) {
    if (isAddlSetupMissing(error)) return NextResponse.json({ error: ADDL_SETUP_HINT, setup_required: true }, { status: 500 })
    const e = splitAddlError(error.message)
    return NextResponse.json({ error: e.text, code: e.code }, { status: 409 })
  }
  return NextResponse.json({ ok: true, result: data })
}
