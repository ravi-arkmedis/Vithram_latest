import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/stop-meetings/[id]/action-items — action items for one meeting,
// with LIVE status pulled from custom_tasks (source of truth).
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const service = getServiceClient()
    const { data, error } = await service
      .from('stop_meeting_action_items')
      .select(`
        *,
        assignee:assigned_to(id, name, email, department),
        requester:requested_by(id, name, email),
        task:custom_task_id(id, status, priority, due_date)
      `)
      .eq('meeting_id', id)
      .order('created_at', { ascending: true })

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    const items = (data || []).map((a: any) => ({
      id: a.id,
      meeting_id: a.meeting_id,
      agenda_section: a.agenda_section,
      description: a.description,
      highlight: a.highlight,
      requested_by: a.requested_by,
      requested_by_name: a.requester?.name || a.requester?.email || null,
      assigned_to: a.assigned_to,
      assigned_to_name: a.assignee?.name || a.assignee?.email || null,
      department: a.department,
      due_date: a.due_date,
      custom_task_id: a.custom_task_id,
      status: a.task?.status || a.status_cache || 'pending',
      created_at: a.created_at,
    }))

    return NextResponse.json({ action_items: items })
  } catch (err) {
    console.error('[v0] Error fetching action items:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// POST /api/stop-meetings/[id]/action-items
// Body: { agenda_section, description, highlight?, requested_by?, assigned_to?,
//         department?, due_date?, priority? }
// If an assignee is provided, this ALSO creates a real row in custom_tasks
// using the exact same insert contract as POST /api/tasks/my-tasks, and
// stores the returned task id on custom_task_id. Without an assignee the
// row is saved as a note only — no task is created (matches existing
// custom_tasks contract, which requires assigned_to).
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const {
    agenda_section,
    description,
    highlight,
    requested_by,
    assigned_to,
    department,
    due_date,
    priority,
  } = body

  if (!description?.trim()) return NextResponse.json({ error: 'description is required' }, { status: 400 })

  try {
    const service = getServiceClient()

    // Fetch meeting date for the traceability prefix + task title.
    const { data: meeting } = await service
      .from('stop_meetings')
      .select('id, meeting_date')
      .eq('id', id)
      .single()

    let customTaskId: string | null = null

    if (assigned_to) {
      const taskTitle = description.trim().slice(0, 500)
      const { data: task, error: taskError } = await service
        .from('custom_tasks')
        .insert({
          title: taskTitle,
          description: highlight?.trim() || null,
          assigned_to,
          created_by: user.id,
          priority: priority === 'high' ? 'high' : 'normal',
          status: 'pending',
          due_date: due_date || null,
          department: department || null,
          source: 'stop_meeting',
          source_ref: id,
        })
        .select()
        .single()

      if (taskError) {
        // If the optional source/source_ref columns from script 066 haven't
        // been applied yet, retry without them so the action item can still
        // be saved — this keeps Feature 4 working even if that optional
        // migration is skipped.
        if (taskError.message?.includes('source')) {
          const { data: retryTask, error: retryError } = await service
            .from('custom_tasks')
            .insert({
              title: taskTitle,
              description: highlight?.trim() || null,
              assigned_to,
              created_by: user.id,
              priority: priority === 'high' ? 'high' : 'normal',
              status: 'pending',
              due_date: due_date || null,
              department: department || null,
            })
            .select()
            .single()
          if (retryError) return NextResponse.json({ error: retryError.message }, { status: 500 })
          customTaskId = retryTask.id
        } else {
          return NextResponse.json({ error: taskError.message }, { status: 500 })
        }
      } else {
        customTaskId = task.id
      }
    }

    const { data: actionItem, error: actionItemError } = await service
      .from('stop_meeting_action_items')
      .insert({
        meeting_id: id,
        agenda_section: agenda_section || 'action',
        description: description.trim(),
        highlight: highlight?.trim() || null,
        requested_by: requested_by || null,
        assigned_to: assigned_to || null,
        department: department || null,
        due_date: due_date || null,
        custom_task_id: customTaskId,
        status_cache: 'pending',
        created_by: user.id,
      })
      .select()
      .single()

    if (actionItemError) return NextResponse.json({ error: actionItemError.message }, { status: 500 })

    return NextResponse.json({ action_item: actionItem, task_created: !!customTaskId }, { status: 201 })
  } catch (err) {
    console.error('[v0] Error creating action item:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// PATCH /api/stop-meetings/[id]/action-items
// Body: { id, description?, highlight?, assigned_to?, department?, due_date?, priority? }
// Keeps the action-item row AND its linked custom_task in sync.
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { id: itemId, description, highlight, assigned_to, department, due_date, priority } = body
  if (!itemId) return NextResponse.json({ error: 'id is required' }, { status: 400 })

  try {
    const service = getServiceClient()

    const { data: existing, error: fetchError } = await service
      .from('stop_meeting_action_items')
      .select('*')
      .eq('id', itemId)
      .eq('meeting_id', id)
      .single()

    if (fetchError) return NextResponse.json({ error: fetchError.message }, { status: 404 })

    const itemUpdates: Record<string, any> = {}
    if (description !== undefined) itemUpdates.description = description.trim()
    if (highlight !== undefined) itemUpdates.highlight = highlight?.trim() || null
    if (assigned_to !== undefined) itemUpdates.assigned_to = assigned_to || null
    if (department !== undefined) itemUpdates.department = department || null
    if (due_date !== undefined) itemUpdates.due_date = due_date || null

    let newCustomTaskId = existing.custom_task_id

    // Case: item newly gets an assignee and has no linked task yet -> create one.
    if (assigned_to && !existing.custom_task_id) {
      const { data: task, error: taskError } = await service
        .from('custom_tasks')
        .insert({
          title: (description ?? existing.description).trim().slice(0, 500),
          description: (highlight ?? existing.highlight) || null,
          assigned_to,
          created_by: user.id,
          priority: priority === 'high' ? 'high' : 'normal',
          status: 'pending',
          due_date: due_date ?? existing.due_date ?? null,
          department: department ?? existing.department ?? null,
        })
        .select()
        .single()
      if (taskError) return NextResponse.json({ error: taskError.message }, { status: 500 })
      newCustomTaskId = task.id
      itemUpdates.custom_task_id = newCustomTaskId
    } else if (existing.custom_task_id) {
      // Keep the linked task's core fields in sync.
      const taskUpdates: Record<string, any> = { updated_at: new Date().toISOString() }
      if (description !== undefined) taskUpdates.title = description.trim().slice(0, 500)
      if (highlight !== undefined) taskUpdates.description = highlight?.trim() || null
      if (assigned_to !== undefined) taskUpdates.assigned_to = assigned_to || null
      if (department !== undefined) taskUpdates.department = department || null
      if (due_date !== undefined) taskUpdates.due_date = due_date || null
      if (priority !== undefined) taskUpdates.priority = priority === 'high' ? 'high' : 'normal'

      if (Object.keys(taskUpdates).length > 1) {
        await service.from('custom_tasks').update(taskUpdates).eq('id', existing.custom_task_id)
      }
    }

    const { data: updatedItem, error: updateError } = await service
      .from('stop_meeting_action_items')
      .update(itemUpdates)
      .eq('id', itemId)
      .select()
      .single()

    if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 })
    return NextResponse.json({ action_item: updatedItem })
  } catch (err) {
    console.error('[v0] Error updating action item:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// DELETE /api/stop-meetings/[id]/action-items?id=...
// Detaches (does not delete) the linked custom_task; only the creator or an
// owner may delete the action-item row itself.
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const itemId = searchParams.get('id')
  if (!itemId) return NextResponse.json({ error: 'id is required' }, { status: 400 })

  try {
    const service = getServiceClient()

    const { data: item } = await service
      .from('stop_meeting_action_items')
      .select('created_by')
      .eq('id', itemId)
      .eq('meeting_id', id)
      .single()

    const { data: profile } = await service.from('profiles').select('role').eq('id', user.id).single()
    const canDelete = item?.created_by === user.id || profile?.role === 'owner'
    if (!canDelete) return NextResponse.json({ error: 'Only the creator or an owner can delete this action item' }, { status: 403 })

    const { error } = await service
      .from('stop_meeting_action_items')
      .delete()
      .eq('id', itemId)
      .eq('meeting_id', id)

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[v0] Error deleting action item:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
