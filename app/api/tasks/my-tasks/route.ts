import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/tasks/my-tasks
// ?department=sales  → returns all tasks scoped to that department (for dept pages)
// (no dept param)    → returns tasks where the current user is the assignee OR the creator
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const department = searchParams.get('department')

  try {
    const service = getServiceClient()
    let query = service
      .from('custom_tasks')
      .select(`
        id,
        title,
        description,
        priority,
        status,
        due_date,
        created_at,
        assigned_to,
        created_by,
        department,
        assignee:assigned_to(id, name, email, department),
        creator:created_by(id, name, email)
      `)
      .order('created_at', { ascending: false })

    if (department) {
      // Use plain .ilike() with % wildcard — this is the only way PostgREST handles
      // wildcard matching correctly. "sales" matches "Sales", "Sales / OC", "sales", etc.
      const slug = department.toLowerCase().replace(/_/g, ' ')
      query = query.ilike('department', `%${slug}%`)
    } else {
      // Personal view: show tasks assigned to or created by the current user
      query = query.or(`assigned_to.eq.${user.id},created_by.eq.${user.id}`)
    }

    const { data, error } = await query

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    const tasks = (data || []).map((t: any) => ({
      id: t.id,
      title: t.title,
      description: t.description || '',
      priority: t.priority || 'normal',
      status: t.status || 'pending',
      due_date: t.due_date,
      created_at: t.created_at,
      department: t.department || null,
      assigned_to: t.assigned_to,
      assigned_to_name: t.assignee?.name || t.assignee?.email || 'Unknown',
      assigned_by_name: t.creator?.name || t.creator?.email || 'Unknown',
    }))

    return NextResponse.json({ tasks })
  } catch (err) {
    console.error('[v0] Error fetching custom tasks:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// POST /api/tasks/my-tasks
// Create a new custom task
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { title, description, assigned_to, priority, due_date, department } = body

  if (!title?.trim()) return NextResponse.json({ error: 'Title is required' }, { status: 400 })
  if (!assigned_to) return NextResponse.json({ error: 'assigned_to is required' }, { status: 400 })

  try {
    const { data, error } = await supabase
      .from('custom_tasks')
      .insert({
        title: title.trim(),
        description: description?.trim() || null,
        assigned_to,
        created_by: user.id,
        priority: priority || 'normal',
        status: 'pending',
        due_date: due_date || null,
        department: department || null,
      })
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    return NextResponse.json({ task: data })
  } catch (err) {
    console.error('[v0] Error creating custom task:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// PATCH /api/tasks/my-tasks
// Update status of a custom task
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { id, status } = body

  if (!id || !status) return NextResponse.json({ error: 'id and status required' }, { status: 400 })

  try {
    const { data, error } = await supabase
      .from('custom_tasks')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id)
      .or(`assigned_to.eq.${user.id},created_by.eq.${user.id}`)
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    return NextResponse.json({ task: data })
  } catch (err) {
    console.error('[v0] Error updating custom task status:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
