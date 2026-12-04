import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/stop-meetings
// ?from=YYYY-MM-DD&to=YYYY-MM-DD&department=&facilitator=&mode=&status=
// Returns meetings newest-first with lightweight aggregates for the list/history view.
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const from = searchParams.get('from')
  const to = searchParams.get('to')
  const department = searchParams.get('department')
  const facilitator = searchParams.get('facilitator')
  const mode = searchParams.get('mode')
  const status = searchParams.get('status')

  try {
    const service = getServiceClient()

    let query = service
      .from('stop_meetings')
      .select(`
        id, team_name, department, meeting_date, frequency, duration_minutes,
        mode, meeting_link, facilitator_id, status, closure_note,
        created_by, created_at, updated_at, completed_at,
        facilitator:facilitator_id(id, name, email)
      `)
      .order('meeting_date', { ascending: false })
      .order('created_at', { ascending: false })

    if (from) query = query.gte('meeting_date', from)
    if (to) query = query.lte('meeting_date', to)
    if (department) query = query.eq('department', department)
    if (facilitator) query = query.eq('facilitator_id', facilitator)
    if (mode) query = query.eq('mode', mode)
    if (status) query = query.eq('status', status)

    const { data: meetings, error } = await query
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    const meetingIds = (meetings || []).map((m: any) => m.id)

    // Aggregate participant tallies + open action-item counts per meeting.
    let participantsByMeeting: Record<string, any[]> = {}
    let actionItemsByMeeting: Record<string, any[]> = {}

    if (meetingIds.length > 0) {
      const { data: participants } = await service
        .from('stop_meeting_participants')
        .select('id, meeting_id, completion_word, attended')
        .in('meeting_id', meetingIds)

      for (const p of participants || []) {
        participantsByMeeting[p.meeting_id] = participantsByMeeting[p.meeting_id] || []
        participantsByMeeting[p.meeting_id].push(p)
      }

      const { data: actionItems } = await service
        .from('stop_meeting_action_items')
        .select('id, meeting_id, status_cache')
        .in('meeting_id', meetingIds)

      for (const a of actionItems || []) {
        actionItemsByMeeting[a.meeting_id] = actionItemsByMeeting[a.meeting_id] || []
        actionItemsByMeeting[a.meeting_id].push(a)
      }
    }

    const result = (meetings || []).map((m: any) => {
      const participants = participantsByMeeting[m.id] || []
      const actionItems = actionItemsByMeeting[m.id] || []
      return {
        id: m.id,
        team_name: m.team_name,
        department: m.department,
        meeting_date: m.meeting_date,
        frequency: m.frequency,
        duration_minutes: m.duration_minutes,
        mode: m.mode,
        meeting_link: m.meeting_link,
        facilitator_id: m.facilitator_id,
        facilitator_name: m.facilitator?.name || m.facilitator?.email || 'Unknown',
        status: m.status,
        closure_note: m.closure_note,
        created_at: m.created_at,
        completed_at: m.completed_at,
        participant_count: participants.length,
        breakdown_count: participants.filter((p: any) => p.completion_word === 'breakdown').length,
        breakthrough_count: participants.filter((p: any) => p.completion_word === 'breakthrough').length,
        open_action_items: actionItems.filter((a: any) => a.status_cache !== 'approved').length,
        total_action_items: actionItems.length,
      }
    })

    return NextResponse.json({ meetings: result })
  } catch (err) {
    console.error('[v0] Error fetching stop meetings:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// POST /api/stop-meetings
// Creates a meeting header + participant rows.
// Body: { team_name, department, meeting_date, frequency, duration_minutes,
//         mode, meeting_link, facilitator_id, participant_ids: string[] }
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const {
    team_name,
    department,
    meeting_date,
    frequency,
    duration_minutes,
    mode,
    meeting_link,
    facilitator_id,
    participant_ids,
  } = body

  if (!team_name?.trim()) return NextResponse.json({ error: 'Team name is required' }, { status: 400 })
  if (!meeting_date) return NextResponse.json({ error: 'Meeting date is required' }, { status: 400 })

  try {
    const service = getServiceClient()

    // Enforce one meeting per (team_name, meeting_date) — if it already
    // exists, hand back its id so the client can offer to open it instead
    // of erroring out.
    const { data: existing } = await service
      .from('stop_meetings')
      .select('id')
      .eq('team_name', team_name.trim())
      .eq('meeting_date', meeting_date)
      .maybeSingle()

    if (existing) {
      return NextResponse.json(
        { error: 'A meeting for this team and date already exists.', existing_id: existing.id },
        { status: 409 },
      )
    }

    const { data: meeting, error: meetingError } = await service
      .from('stop_meetings')
      .insert({
        team_name: team_name.trim(),
        department: department || null,
        meeting_date,
        frequency: frequency || 'daily',
        duration_minutes: duration_minutes || 15,
        mode: mode === 'online' ? 'online' : 'offline',
        meeting_link: meeting_link || null,
        facilitator_id: facilitator_id || user.id,
        created_by: user.id,
        status: 'draft',
      })
      .select()
      .single()

    if (meetingError) return NextResponse.json({ error: meetingError.message }, { status: 500 })

    const uniqueParticipantIds: string[] = Array.from(
      new Set([...(participant_ids || []), facilitator_id || user.id].filter(Boolean)),
    )

    if (uniqueParticipantIds.length > 0) {
      const { error: participantsError } = await service
        .from('stop_meeting_participants')
        .insert(
          uniqueParticipantIds.map((profile_id) => ({
            meeting_id: meeting.id,
            profile_id,
          })),
        )
      if (participantsError) {
        return NextResponse.json({ error: participantsError.message }, { status: 500 })
      }
    }

    return NextResponse.json({ meeting }, { status: 201 })
  } catch (err) {
    console.error('[v0] Error creating stop meeting:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
