import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/stop-meetings/[id]/outcomes — all outcomes for a meeting
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const service = getServiceClient()
    const { data, error } = await service
      .from('stop_meeting_outcomes')
      .select('*')
      .eq('meeting_id', id)
      .order('sort_order', { ascending: true })

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ outcomes: data || [] })
  } catch (err) {
    console.error('[v0] Error fetching outcomes:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// POST /api/stop-meetings/[id]/outcomes — add an outcome line (max 3 enforced client-side)
// Body: { participant_id, outcome_text, sort_order }
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { participant_id, outcome_text, sort_order } = body

  if (!participant_id) return NextResponse.json({ error: 'participant_id is required' }, { status: 400 })
  if (!outcome_text?.trim()) return NextResponse.json({ error: 'outcome_text is required' }, { status: 400 })

  try {
    const service = getServiceClient()
    const { data, error } = await service
      .from('stop_meeting_outcomes')
      .insert({
        meeting_id: id,
        participant_id,
        outcome_text: outcome_text.trim(),
        sort_order: sort_order ?? 0,
      })
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ outcome: data }, { status: 201 })
  } catch (err) {
    console.error('[v0] Error adding outcome:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// PATCH /api/stop-meetings/[id]/outcomes
// Body: { id, outcome_text?, sort_order? }
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { id: outcomeId, outcome_text, sort_order } = body
  if (!outcomeId) return NextResponse.json({ error: 'id is required' }, { status: 400 })

  const updates: Record<string, any> = {}
  if (outcome_text !== undefined) updates.outcome_text = outcome_text.trim()
  if (sort_order !== undefined) updates.sort_order = sort_order

  try {
    const service = getServiceClient()
    const { data, error } = await service
      .from('stop_meeting_outcomes')
      .update(updates)
      .eq('id', outcomeId)
      .eq('meeting_id', id)
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ outcome: data })
  } catch (err) {
    console.error('[v0] Error updating outcome:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// DELETE /api/stop-meetings/[id]/outcomes?id=...
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const outcomeId = searchParams.get('id')
  if (!outcomeId) return NextResponse.json({ error: 'id is required' }, { status: 400 })

  try {
    const service = getServiceClient()
    const { error } = await service
      .from('stop_meeting_outcomes')
      .delete()
      .eq('id', outcomeId)
      .eq('meeting_id', id)

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[v0] Error deleting outcome:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
