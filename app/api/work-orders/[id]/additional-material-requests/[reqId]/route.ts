import { NextResponse } from 'next/server'
import { requireWorkOrderOperationsAccess } from '@/lib/work-orders/operations-access'
import { getServiceClient, getSessionUser } from '@/lib/qc/raw-material-testing-server'
import { validateRequestBody } from '@/lib/wo-additional-material-server'
import { ADDL_SETUP_HINT, ADDL_UUID, isAddlSetupMissing, splitAddlError } from '@/lib/wo-additional-material'

/**
 * PATCH /api/work-orders/[id]/additional-material-requests/[reqId]
 * body.action = 'edit' | 'cancel'. Only a Pending request can change; the database function locks the request, checks the
 * version the user was looking at and records the previous values, the reason and the user. No stock effect.
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string; reqId: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const service = getServiceClient()
  const denied = await requireWorkOrderOperationsAccess(service, user.id)
  if (denied) return denied

  const { id, reqId } = await params
  const body = await req.json().catch(() => ({}))
  const version = Number(body?.version)
  if (!ADDL_UUID.test(id) || !ADDL_UUID.test(reqId) || !Number.isInteger(version)) {
    return NextResponse.json({ error: 'Invalid request. Nothing was changed.' }, { status: 400 })
  }

  // The request must belong to this Work Order.
  const { data: owner, error: ownerError } = await service
    .from('wo_additional_material_requests')
    .select('id')
    .eq('id', reqId)
    .eq('work_order_id', id)
    .maybeSingle()
  if (ownerError) {
    if (isAddlSetupMissing(ownerError)) return NextResponse.json({ error: ADDL_SETUP_HINT, setup_required: true }, { status: 500 })
    return NextResponse.json({ error: `The request could not be read: ${ownerError.message}` }, { status: 500 })
  }
  if (!owner) return NextResponse.json({ error: 'The request was not found on this Work Order.' }, { status: 404 })

  const { data: profile } = await service.from('profiles').select('name').eq('id', user.id).maybeSingle()
  const userName = profile?.name || user.email || null
  const changeReason = typeof body?.change_reason === 'string' ? body.change_reason.trim() : ''
  if (!changeReason) return NextResponse.json({ error: 'Enter a reason. Nothing was changed.' }, { status: 400 })
  if (changeReason.length > 1000) return NextResponse.json({ error: 'The reason is too long (1000 characters at most).' }, { status: 400 })

  let rpc
  if (body?.action === 'cancel') {
    rpc = await service.rpc('wo_addl_request_cancel', {
      p_request_id: reqId,
      p_expected_version: version,
      p_reason: changeReason,
      p_user_id: user.id,
      p_user_name: userName,
    })
  } else if (body?.action === 'edit') {
    const checked = await validateRequestBody(service, id, body)
    if ('error' in checked) return NextResponse.json({ error: `${checked.error} Nothing was changed.` }, { status: 400 })
    rpc = await service.rpc('wo_addl_request_edit', {
      p_request_id: reqId,
      p_expected_version: version,
      p_purpose: checked.purpose,
      p_replacement_line_id: checked.replacementLineId,
      p_reason: checked.reason,
      p_change_reason: changeReason,
      p_lines: checked.lines,
      p_user_id: user.id,
      p_user_name: userName,
    })
  } else {
    return NextResponse.json({ error: 'Invalid request. Nothing was changed.' }, { status: 400 })
  }

  if (rpc.error) {
    if (isAddlSetupMissing(rpc.error)) return NextResponse.json({ error: ADDL_SETUP_HINT, setup_required: true }, { status: 500 })
    const e = splitAddlError(rpc.error.message)
    return NextResponse.json({ error: e.text, code: e.code }, { status: 409 })
  }
  return NextResponse.json({ ok: true, result: rpc.data })
}
