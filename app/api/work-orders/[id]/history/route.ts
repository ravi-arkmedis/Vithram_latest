import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { recordWoEvent } from '@/lib/work-order-history'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/work-orders/[id]/history — read-only, chronological events for this work order only.
// Reading never writes anything.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const service = getServiceClient()

  const { data, error } = await service
    .from('work_order_history')
    .select('id, wo_id, event_at, user_id, user_name, action, reason, details, amendment_no, amendment_ref, changes')
    .eq('wo_id', id)
    .order('event_at', { ascending: true })
    .order('id', { ascending: true })

  if (error) {
    if (/work_order_history/i.test(error.message)) {
      return NextResponse.json(
        { error: 'Work order history needs database script 156_work_order_attachments_history.sql to be run first.' },
        { status: 400 },
      )
    }
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  return NextResponse.json({ history: data ?? [] })
}

// POST /api/work-orders/[id]/history  { note }
// Adds a free-text note to this work order's history as a "Note Added" event.
// It changes nothing else on the work order.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json().catch(() => ({}))
  const note = String(body.note ?? '').trim()
  if (!note) return NextResponse.json({ error: 'Enter a note before adding it.' }, { status: 400 })
  if (note.length > 2000) return NextResponse.json({ error: 'A note can be at most 2000 characters.' }, { status: 400 })

  const service = getServiceClient()
  const { data: wo, error: woErr } = await service.from('work_orders').select('id, wo_number').eq('id', id).maybeSingle()
  if (woErr) return NextResponse.json({ error: woErr.message }, { status: 500 })
  if (!wo) return NextResponse.json({ error: 'Work order not found.' }, { status: 404 })

  const failure = await recordWoEvent(service, {
    woId: id,
    userId: user.id,
    action: 'Note Added',
    details: note,
  })
  if (failure) {
    const hint = /work_order_history/i.test(failure)
      ? 'Work order history needs database script 156_work_order_attachments_history.sql to be run first.'
      : failure
    return NextResponse.json({ error: hint }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
