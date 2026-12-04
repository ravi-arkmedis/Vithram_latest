import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { requireStoresAccess } from '@/lib/stores/access'
import { loadProductionReturns, loadProductionReturnEvents } from '@/lib/stores/production-returns'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ERROR_CODE = /^(NOT_FOUND|STATUS|STALE|CONNECTION|REASON):\s*/

// POST /api/stores/receiving/production-returns/[returnId]/send-back — Stores sends ONE Awaiting Stores return back for correction.
// Only the reason and the values the popup showed (used purely to detect a changed submission) are read from the caller; the return,
// source, quantity and date are never taken from the request. The database function rechecks status, version, quantity, date and
// connections in one locked transaction and saves the status, reason and History event together, or nothing. There is no stock,
// reservation or Stock History effect. A retry with the same request_key returns the saved result and adds no second event.
export async function POST(req: Request, { params }: { params: Promise<{ returnId: string }> }) {
  const { returnId } = await params
  if (!UUID.test(returnId)) return NextResponse.json({ error: 'Invalid return.' }, { status: 400 })

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const denied = await requireStoresAccess(service, user.id)
  if (denied) return denied

  const body = await req.json().catch(() => ({}))
  const reason = typeof body?.reason === 'string' ? body.reason.trim() : ''
  const requestKey = typeof body?.request_key === 'string' ? body.request_key.trim() : ''
  const expectedVersion = Number(body?.expected_version)
  const expectedQuantity = Number(body?.expected_quantity)
  const expectedReturnDate = typeof body?.expected_return_date === 'string' ? body.expected_return_date : ''

  if (!reason) {
    return NextResponse.json({ error: 'A reason is required. Explain what Production must correct.', code: 'REASON' }, { status: 400 })
  }
  if (reason.length > 1000) {
    return NextResponse.json({ error: 'The reason is longer than 1000 characters.', code: 'REASON' }, { status: 400 })
  }
  if (requestKey.length < 8 || requestKey.length > 100) {
    return NextResponse.json({ error: 'A valid request key is required.' }, { status: 400 })
  }
  if (!Number.isInteger(expectedVersion) || !Number.isFinite(expectedQuantity) || Number.isNaN(new Date(expectedReturnDate).getTime())) {
    return NextResponse.json(
      { error: 'The entry shown in the popup could not be matched to the saved return. Reload and try again.', code: 'STALE' },
      { status: 409 },
    )
  }

  const { data: profile, error: profileError } = await service.from('profiles').select('name').eq('id', user.id).maybeSingle()
  if (profileError) {
    return NextResponse.json({ error: 'The sending-back user could not be identified. Nothing was changed.' }, { status: 500 })
  }
  const userName = profile?.name || user.email || null

  const { data, error } = await service.rpc('stores_send_back_production_return', {
    p_return_id: returnId,
    p_user_id: user.id,
    p_user_name: userName,
    p_reason: reason,
    p_request_key: requestKey,
    p_expected_version: expectedVersion,
    p_expected_quantity: expectedQuantity,
    p_expected_return_date: expectedReturnDate,
  })

  if (error) {
    if (/stores_send_back_production_return|could not find the function/i.test(error.message)) {
      return NextResponse.json(
        { error: 'Send Back for Correction needs database script 171 to be run first (scripts/171_stores_send_back_production_return.sql).' },
        { status: 500 },
      )
    }
    const code = ERROR_CODE.exec(error.message)?.[1] ?? null
    const message = error.message.replace(ERROR_CODE, '')
    const status = code === 'NOT_FOUND' ? 404 : code === 'REASON' ? 400 : code ? 409 : 500
    return NextResponse.json({ error: message, code }, { status })
  }

  // The send-back is already saved at this point. If the re-read fails, say so instead of reporting a failed save.
  try {
    const [row] = await loadProductionReturns(service, returnId)
    const history = await loadProductionReturnEvents(service, returnId)
    return NextResponse.json({ ok: true, already_sent_back: data?.already_sent_back === true, return: row ?? null, events: history.events })
  } catch {
    return NextResponse.json({ ok: true, already_sent_back: data?.already_sent_back === true, return: null, events: null })
  }
}
