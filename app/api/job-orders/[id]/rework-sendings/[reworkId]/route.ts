import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import {
  REWORK_SETUP_HINT,
  isReworkSetupError,
  loadReworkContext,
  loadReworkDetail,
  sendingBlockReason,
} from '@/lib/job-order-rework'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/job-orders/[id]/rework-sendings/[reworkId] — read-only sending details
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; reworkId: string }> },
) {
  const { id, reworkId } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const { error, detail } = await loadReworkDetail(service, id, reworkId)
  if (error) {
    if (isReworkSetupError(error)) return NextResponse.json({ error: REWORK_SETUP_HINT }, { status: 409 })
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  if (!detail) return NextResponse.json({ error: 'Rework sending not found.' }, { status: 404 })

  const ctx = await loadReworkContext(service, id)
  const block = ctx ? sendingBlockReason(ctx.jo, ctx.woStatus, ctx.sentActive) : null
  const amendBlockReason = detail.has_created_return
    ? 'A return GRN has already been created against this sending, so it can no longer be amended.'
    : block

  return NextResponse.json({
    sending: detail,
    canAmend: !amendBlockReason,
    amendBlockReason,
    context: ctx
      ? {
          jo_number: ctx.jo.jo_number,
          wo_number: ctx.woNumber,
          component_code: ctx.jo.component_code,
          process: ctx.jo.operation_name ?? ctx.jo.operation_code ?? null,
          vendor: ctx.jo.vendor_name ?? null,
        }
      : null,
  })
}
