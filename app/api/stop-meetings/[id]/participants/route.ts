import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/stop-meetings/[id]/participants — list participants for a meeting
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const service = getServiceClient()
    const { data, error } = await service
      .from('stop_meeting_participants')
      .select(`
        id, meeting_id, profile_id, attended, completion_word, completion_note, created_at,
        profile:profile_id(id, name, email, department)
      `)
      .eq('meeting_id', id)

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    return NextResponse.json({
      participants: (data || []).map((p: any) => ({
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
    console.error('[v0] Error fetching participants:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// PATCH /api/stop-meetings/[id]/participants
// Body: { participant_id, completion_word?, completion_note?, attended? }
// Autosave one participant row at a time (Completion round).
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { participant_id, completion_word, completion_note, attended } = body

  if (!participant_id) return NextResponse.json({ error: 'participant_id is required' }, { status: 400 })

  const updates: Record<string, any> = {}
  if ('completion_word' in body) updates.completion_word = completion_word || null
  if ('completion_note' in body) updates.completion_note = completion_note || null
  if ('attended' in body) updates.attended = attended

  try {
    const service = getServiceClient()
    const { data, error } = await service
      .from('stop_meeting_participants')
      .update(updates)
      .eq('id', participant_id)
      .eq('meeting_id', id)
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ participant: data })
  } catch (err) {
    console.error('[v0] Error updating participant:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// POST /api/stop-meetings/[id]/participants — add a participant mid-meeting
// Body: { profile_id }
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { profile_id } = body
  if (!profile_id) return NextResponse.json({ error: 'profile_id is required' }, { status: 400 })

  try {
    const service = getServiceClient()
    const { data, error } = await service
      .from('stop_meeting_participants')
      .insert({ meeting_id: id, profile_id })
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ participant: data }, { status: 201 })
  } catch (err) {
    console.error('[v0] Error adding participant:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// DELETE /api/stop-meetings/[id]/participants?participant_id=...
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const participantId = searchParams.get('participant_id')
  if (!participantId) return NextResponse.json({ error: 'participant_id is required' }, { status: 400 })

  try {
    const service = getServiceClient()
    const { error } = await service
      .from('stop_meeting_participants')
      .delete()
      .eq('id', participantId)
      .eq('meeting_id', id)

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[v0] Error removing participant:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
