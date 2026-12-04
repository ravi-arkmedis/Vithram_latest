import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { REWORK_SETUP_HINT, isReworkSetupError, reworkErrorMessage } from '@/lib/job-order-rework'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// POST /api/job-orders/[id]/rework-sendings/[reworkId]/amend — correct Sent Date / source quantities before any return GRN
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; reworkId: string }> },
) {
  const { id, reworkId } = await params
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

  // The sending must belong to the Job Order in the URL.
  const { data: rw } = await service
    .from('job_order_rework_sendings')
    .select('id')
    .eq('id', reworkId)
    .eq('job_order_id', id)
    .maybeSingle()
  if (!rw) return NextResponse.json({ error: 'Rework sending not found.' }, { status: 404 })

  const { data: profile } = await service.from('profiles').select('name').eq('id', user.id).maybeSingle()
  const sources = Array.isArray(body?.sources)
    ? body.sources.map((s: any) => ({ source_id: String(s?.source_id ?? ''), qty: s?.qty ?? 0 }))
    : null

  const { data, error } = await service.rpc('jo_rework_amend', {
    p_rework_id: reworkId,
    p_sent_date: body?.sent_date || null,
    p_sources: sources,
    p_reason: String(body?.reason ?? ''),
    p_expected_amendments: Number.isInteger(body?.amendment_count) ? body.amendment_count : null,
    p_user_id: user.id,
    p_user_name: profile?.name ?? user.email ?? null,
  })

  if (error) {
    if (isReworkSetupError(error) && !String(error.message).includes('Nothing was')) {
      return NextResponse.json({ error: REWORK_SETUP_HINT }, { status: 409 })
    }
    return NextResponse.json({ error: reworkErrorMessage(error) }, { status: 400 })
  }
  return NextResponse.json({ ok: true, sending: data })
}
