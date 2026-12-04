import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/stop-meetings/action-items
// ?status=&overdue=true&department=&assignee=&from=&to=
// Cross-meeting action item tracker. Reads LIVE status from custom_tasks
// (the source of truth) and refreshes status_cache as it goes, so the
// tracker never needs an extra join elsewhere and stays consistent with
// My Tasks / Department Tasks.
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const status = searchParams.get('status')
  const overdueOnly = searchParams.get('overdue') === 'true'
  const department = searchParams.get('department')
  const assignee = searchParams.get('assignee')
  const from = searchParams.get('from')
  const to = searchParams.get('to')

  try {
    const service = getServiceClient()

    let query = service
      .from('stop_meeting_action_items')
      .select(`
        id, meeting_id, agenda_section, description, highlight, department,
        due_date, custom_task_id, status_cache, created_at,
        assignee:assigned_to(id, name, email),
        requester:requested_by(id, name, email),
        meeting:meeting_id(id, team_name, meeting_date),
        task:custom_task_id(id, status, priority, due_date)
      `)
      .order('created_at', { ascending: false })

    if (department) query = query.eq('department', department)
    if (assignee) query = query.eq('assigned_to', assignee)
    if (from) query = query.gte('created_at', from)
    if (to) query = query.lte('created_at', to)

    const { data, error } = await query
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    const today = new Date().toISOString().split('T')[0]

    // Refresh status_cache from the linked task (source of truth) so the
    // mirror never drifts, without blocking the response.
    const staleMirrors: Array<{ id: string; status: string }> = []

    let items = (data || []).map((a: any) => {
      const liveStatus = a.task?.status || a.status_cache || 'pending'
      if (a.custom_task_id && liveStatus !== a.status_cache) {
        staleMirrors.push({ id: a.id, status: liveStatus })
      }
      return {
        id: a.id,
        meeting_id: a.meeting_id,
        meeting_team_name: a.meeting?.team_name || null,
        meeting_date: a.meeting?.meeting_date || null,
        agenda_section: a.agenda_section,
        description: a.description,
        highlight: a.highlight,
        requested_by_name: a.requester?.name || a.requester?.email || null,
        assigned_to: a.assignee?.id || null,
        assigned_to_name: a.assignee?.name || a.assignee?.email || null,
        department: a.department,
        due_date: a.due_date,
        custom_task_id: a.custom_task_id,
        status: liveStatus,
        overdue: !!a.due_date && a.due_date < today && liveStatus !== 'approved',
      }
    })

    if (staleMirrors.length > 0) {
      await Promise.all(
        staleMirrors.map((m) =>
          service.from('stop_meeting_action_items').update({ status_cache: m.status }).eq('id', m.id),
        ),
      )
    }

    if (status) items = items.filter((i) => i.status === status)
    if (overdueOnly) items = items.filter((i) => i.overdue)

    const summary = {
      total: items.length,
      pending: items.filter((i) => i.status === 'pending').length,
      in_progress: items.filter((i) => i.status === 'in_progress').length,
      awaiting_information: items.filter((i) => i.status === 'awaiting_information').length,
      approved: items.filter((i) => i.status === 'approved').length,
      overdue: items.filter((i) => i.overdue).length,
    }

    return NextResponse.json({ action_items: items, summary })
  } catch (err) {
    console.error('[v0] Error fetching action item tracker:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// PATCH /api/stop-meetings/action-items
// Body: { id, status } — proxies to custom_tasks (source of truth) and
// refreshes status_cache on the action-item row.
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { id, status } = body
  if (!id || !status) return NextResponse.json({ error: 'id and status are required' }, { status: 400 })

  const validStatuses = ['pending', 'in_progress', 'awaiting_information', 'approved']
  if (!validStatuses.includes(status)) {
    return NextResponse.json({ error: 'Invalid status' }, { status: 400 })
  }

  try {
    const service = getServiceClient()

    const { data: actionItem, error: fetchError } = await service
      .from('stop_meeting_action_items')
      .select('id, custom_task_id')
      .eq('id', id)
      .single()

    if (fetchError) return NextResponse.json({ error: fetchError.message }, { status: 404 })
    if (!actionItem.custom_task_id) {
      return NextResponse.json({ error: 'This action item has no linked task to update' }, { status: 400 })
    }

    const { error: taskError } = await service
      .from('custom_tasks')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', actionItem.custom_task_id)

    if (taskError) return NextResponse.json({ error: taskError.message }, { status: 500 })

    const { data: updated, error: updateError } = await service
      .from('stop_meeting_action_items')
      .update({ status_cache: status })
      .eq('id', id)
      .select()
      .single()

    if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 })
    return NextResponse.json({ action_item: updated })
  } catch (err) {
    console.error('[v0] Error updating tracked action item:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
