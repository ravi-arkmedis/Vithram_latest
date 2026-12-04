import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/stop-meetings/[id] — meeting header + participants (with profile info)
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const service = getServiceClient()

    const { data: meeting, error: meetingError } = await service
      .from('stop_meetings')
      .select(`
        id, team_name, department, meeting_date, frequency, duration_minutes,
        mode, meeting_link, facilitator_id, status, closure_note,
        created_by, created_at, updated_at, completed_at,
        facilitator:facilitator_id(id, name, email)
      `)
      .eq('id', id)
      .single()

    if (meetingError) return NextResponse.json({ error: meetingError.message }, { status: 404 })

    const { data: participants, error: participantsError } = await service
      .from('stop_meeting_participants')
      .select(`
        id, meeting_id, profile_id, attended, completion_word, completion_note, created_at,
        profile:profile_id(id, name, email, department)
      `)
      .eq('meeting_id', id)

    if (participantsError) return NextResponse.json({ error: participantsError.message }, { status: 500 })

    return NextResponse.json({
      meeting: {
        ...meeting,
        facilitator_name: (meeting as any).facilitator?.name || (meeting as any).facilitator?.email || 'Unknown',
      },
      participants: (participants || []).map((p: any) => ({
        id: p.id,
        meeting_id: p.meeting_id,
        profile_id: p.profile_id,
        attended: p.attended,
        completion_word: p.completion_word,
        completion_note: p.completion_note,
        name: p.profile?.name || p.profile?.email || 'Unknown',
        email: p.profile?.email || '',
        department: p.profile?.department || '',
      })),
    })
  } catch (err) {
    console.error('[v0] Error fetching stop meeting:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// PATCH /api/stop-meetings/[id] — update header fields / status
// Body may include any of: team_name, department, meeting_date, frequency,
// duration_minutes, mode, meeting_link, facilitator_id, status, closure_note
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const updates: Record<string, any> = {}

  const allowedFields = [
    'team_name', 'department', 'meeting_date', 'frequency', 'duration_minutes',
    'mode', 'meeting_link', 'facilitator_id', 'status', 'closure_note',
  ]
  for (const field of allowedFields) {
    if (field in body) updates[field] = body[field]
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 })
  }

  if (updates.status === 'completed') {
    updates.completed_at = new Date().toISOString()
  }
  if (updates.status === 'in_progress') {
    updates.completed_at = null
  }

  try {
    const service = getServiceClient()
    const { data, error } = await service
      .from('stop_meetings')
      .update(updates)
      .eq('id', id)
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ meeting: data })
  } catch (err) {
    console.error('[v0] Error updating stop meeting:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// DELETE /api/stop-meetings/[id]
// Cascades participants/outcomes/action-items. Linked custom_tasks are
// DETACHED (custom_task_id set null) so already-assigned work is preserved.
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const service = getServiceClient()

    const { data: meeting } = await service
      .from('stop_meetings')
      .select('created_by')
      .eq('id', id)
      .single()

    const { data: profile } = await service
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    const canDelete = meeting?.created_by === user.id || profile?.role === 'owner'
    if (!canDelete) return NextResponse.json({ error: 'Only the creator or an owner can delete this meeting' }, { status: 403 })

    // Detach linked tasks first — they must survive the meeting's deletion.
    const { error: detachError } = await service
      .from('stop_meeting_action_items')
      .update({ custom_task_id: null })
      .eq('meeting_id', id)
      .not('custom_task_id', 'is', null)

    if (detachError) return NextResponse.json({ error: detachError.message }, { status: 500 })

    const { error } = await service
      .from('stop_meetings')
      .delete()
      .eq('id', id)

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[v0] Error deleting stop meeting:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
