import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/stop-meetings/[id]/summary — fully hydrated meeting object for the
// read-only template view (header, participants + completion words, outcomes
// grouped by participant, action items with LIVE task status).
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

    const { data: participants } = await service
      .from('stop_meeting_participants')
      .select(`
        id, profile_id, attended, completion_word, completion_note,
        profile:profile_id(id, name, email, department)
      `)
      .eq('meeting_id', id)

    const participantIds = (participants || []).map((p: any) => p.id)

    let outcomesByParticipant: Record<string, any[]> = {}
    if (participantIds.length > 0) {
      const { data: outcomes } = await service
        .from('stop_meeting_outcomes')
        .select('*')
        .in('participant_id', participantIds)
        .order('sort_order', { ascending: true })

      for (const o of outcomes || []) {
        outcomesByParticipant[o.participant_id] = outcomesByParticipant[o.participant_id] || []
        outcomesByParticipant[o.participant_id].push(o)
      }
    }

    const { data: actionItems } = await service
      .from('stop_meeting_action_items')
      .select(`
        *,
        assignee:assigned_to(id, name, email),
        requester:requested_by(id, name, email),
        task:custom_task_id(id, status, priority, due_date)
      `)
      .eq('meeting_id', id)
      .order('created_at', { ascending: true })

    return NextResponse.json({
      meeting: {
        ...meeting,
        facilitator_name: (meeting as any).facilitator?.name || (meeting as any).facilitator?.email || 'Unknown',
      },
      participants: (participants || []).map((p: any) => ({
        id: p.id,
        profile_id: p.profile_id,
        attended: p.attended,
        completion_word: p.completion_word,
        completion_note: p.completion_note,
        name: p.profile?.name || p.profile?.email || 'Unknown',
        department: p.profile?.department || '',
        outcomes: (outcomesByParticipant[p.id] || []).map((o) => o.outcome_text),
      })),
      action_items: (actionItems || []).map((a: any) => ({
        id: a.id,
        agenda_section: a.agenda_section,
        description: a.description,
        highlight: a.highlight,
        requested_by_name: a.requester?.name || a.requester?.email || null,
        assigned_to_name: a.assignee?.name || a.assignee?.email || null,
        department: a.department,
        due_date: a.due_date,
        status: a.task?.status || a.status_cache || 'pending',
      })),
    })
  } catch (err) {
    console.error('[v0] Error fetching stop meeting summary:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
