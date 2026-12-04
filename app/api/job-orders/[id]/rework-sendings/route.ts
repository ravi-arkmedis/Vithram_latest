import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import {
  REWORK_SETUP_HINT,
  isReworkSetupError,
  loadEligibleSources,
  loadReworkContext,
  loadReworkHistory,
  reworkErrorMessage,
  sendingBlockReason,
} from '@/lib/job-order-rework'
import { recordJoEvent } from '@/lib/job-order-server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/job-orders/[id]/rework-sendings — Rework History rows + eligible source receipts for the popup
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const ctx = await loadReworkContext(service, id)
  if (!ctx) return NextResponse.json({ error: 'Job order not found.' }, { status: 404 })

  const history = await loadReworkHistory(service, {
    id,
    component_code: ctx.jo.component_code,
    component_name: ctx.jo.component_name,
    uom: ctx.jo.uom,
  })
  if (history.error) {
    if (isReworkSetupError(history.error)) {
      return NextResponse.json({ setupRequired: true, message: REWORK_SETUP_HINT, sendings: [], sources: [] })
    }
    return NextResponse.json({ error: history.error.message }, { status: 500 })
  }

  const eligible = await loadEligibleSources(service, id)
  if (eligible.error && !isReworkSetupError(eligible.error)) {
    return NextResponse.json({ error: eligible.error.message }, { status: 500 })
  }

  return NextResponse.json({
    sendings: history.rows,
    sources: eligible.rows,
    blockReason: sendingBlockReason(ctx.jo, ctx.woStatus, ctx.sentActive),
    context: {
      jo_number: ctx.jo.jo_number,
      wo_number: ctx.woNumber,
      component_code: ctx.jo.component_code,
      component_name: ctx.jo.component_name,
      uom: ctx.jo.uom,
      process: ctx.jo.operation_name ?? ctx.jo.operation_code ?? null,
      vendor: ctx.jo.vendor_name ?? null,
    },
  })
}

// POST /api/job-orders/[id]/rework-sendings — record ONE sending (all checks re-run inside one locked transaction)
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  let body: any
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  }

  const service = getServiceClient()
  const { data: profile } = await service.from('profiles').select('name').eq('id', user.id).maybeSingle()

  const sources = Array.isArray(body?.sources)
    ? body.sources.map((s: any) => ({ grn_line_id: String(s?.grn_line_id ?? ''), qty: s?.qty ?? 0 }))
    : null
  const requestKey = typeof body?.request_key === 'string' && body.request_key.trim() ? body.request_key.trim() : null

  const { data, error } = await service.rpc('jo_rework_send', {
    p_jo_id: id,
    p_sent_date: body?.sent_date || null,
    p_sources: sources,
    p_request_key: requestKey,
    p_user_id: user.id,
    p_user_name: profile?.name ?? user.email ?? null,
  })

  if (error) {
    if (isReworkSetupError(error) && !String(error.message).includes('Nothing was')) {
      return NextResponse.json({ error: REWORK_SETUP_HINT, setupRequired: true }, { status: 409 })
    }
    return NextResponse.json({ error: reworkErrorMessage(error) }, { status: 400 })
  }

  // A double click / retry returns the sending that already exists; it was logged when first created.
  if (data && !data.already_sent) {
    const qty = Number(data.sent_qty)
    const sentDate = data.sent_date ? String(data.sent_date).slice(0, 10) : null
    await recordJoEvent(service, {
      joId: id,
      userId: user.id,
      action: 'Rework Sent',
      details: `${data.rework_reference ?? 'Rework sending'}: ${Number.isFinite(qty) ? `${qty} ` : ''}sent for rework${sentDate ? ` on ${sentDate}` : ''}.`,
    })
  }

  return NextResponse.json({ ok: true, sending: data })
}
