import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { JO_SETUP_HINT } from '@/lib/job-order-server'

const MAX_NOTE_LENGTH = 2000

function isCancelledStatus(status: unknown) {
  return String(status ?? '').trim().toLowerCase().startsWith('cancel')
}

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

/** Read-only: every saved note of this Job Order, oldest first. Writes nothing. */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const { data, error } = await service
    .from('job_order_notes')
    .select('id, created_at, user_name, note')
    .eq('jo_id', id)
    .order('created_at', { ascending: true })
  if (error) {
    const setupNeeded = /job_order_notes|relation|does not exist/i.test(error.message)
    return NextResponse.json(
      { error: setupNeeded ? `Notes are not set up yet. ${JO_SETUP_HINT}` : error.message },
      { status: setupNeeded ? 409 : 500 },
    )
  }
  return NextResponse.json({ notes: data ?? [] })
}

/**
 * Adds one internal note to a saved Draft, In Progress or Completed Job Order (never Cancelled).
 * A note only inserts a job_order_notes row:
 * it never touches the Job Order itself (status, quantities, Special Instructions, operation or
 * routing remarks), never sends anything and never moves stock. Author and time are recorded here,
 * not accepted from the client.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  const note = typeof body?.note === 'string' ? body.note.trim() : ''
  if (!note) return NextResponse.json({ error: 'Enter a note before adding it.' }, { status: 400 })
  if (note.length > MAX_NOTE_LENGTH) {
    return NextResponse.json({ error: `A note can be at most ${MAX_NOTE_LENGTH} characters.` }, { status: 400 })
  }

  const service = getServiceClient()

  const { data: jo, error: joErr } = await service
    .from('job_orders')
    .select('id, status')
    .eq('id', id)
    .maybeSingle()
  if (joErr) return NextResponse.json({ error: joErr.message }, { status: 500 })
  if (!jo) return NextResponse.json({ error: 'Job Order not found. Save the Draft first.' }, { status: 404 })
  if (isCancelledStatus(jo.status)) {
    return NextResponse.json({ error: 'Notes cannot be added to a Cancelled Job Order.' }, { status: 409 })
  }

  const { data: profile } = await service
    .from('profiles')
    .select('name, email')
    .eq('id', user.id)
    .maybeSingle()

  const { data: saved, error } = await service
    .from('job_order_notes')
    .insert({
      jo_id: id,
      user_id: user.id,
      user_name: profile?.name || profile?.email || null,
      note,
    })
    .select('id, created_at, user_name, note')
    .single()

  if (error) {
    const setupNeeded = /job_order_notes|relation|does not exist/i.test(error.message)
    return NextResponse.json(
      { error: setupNeeded ? `Notes are not set up yet. ${JO_SETUP_HINT}` : error.message },
      { status: setupNeeded ? 409 : 500 },
    )
  }

  return NextResponse.json({ note: saved }, { status: 201 })
}

/**
 * Deletes ONE ordinary note (?noteId=...) of a saved, non-Cancelled Job Order. Only that job_order_notes
 * row is removed: the Job Order, its status, quantities, instructions, sendings, stock and the protected
 * automatic History Log (job_order_history) are never touched.
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const noteId = new URL(request.url).searchParams.get('noteId')?.trim()
  if (!noteId) return NextResponse.json({ error: 'Select the note to delete.' }, { status: 400 })

  const service = getServiceClient()

  const { data: jo, error: joErr } = await service
    .from('job_orders')
    .select('id, status')
    .eq('id', id)
    .maybeSingle()
  if (joErr) return NextResponse.json({ error: joErr.message }, { status: 500 })
  if (!jo) return NextResponse.json({ error: 'Job Order not found.' }, { status: 404 })
  if (isCancelledStatus(jo.status)) {
    return NextResponse.json({ error: 'Notes cannot be deleted on a Cancelled Job Order.' }, { status: 409 })
  }

  const { data: existing, error: findErr } = await service
    .from('job_order_notes')
    .select('id')
    .eq('id', noteId)
    .eq('jo_id', id)
    .maybeSingle()
  if (findErr) return NextResponse.json({ error: findErr.message }, { status: 500 })
  if (!existing) return NextResponse.json({ error: 'This note no longer exists.' }, { status: 404 })

  const { error } = await service
    .from('job_order_notes')
    .delete()
    .eq('id', noteId)
    .eq('jo_id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ ok: true })
}
