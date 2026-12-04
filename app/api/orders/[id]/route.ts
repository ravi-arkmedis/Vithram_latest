import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/orders/[id]  — fetch a single order + its documents + its checklists
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const service = getServiceClient()

  const [orderRes, documentsRes, checklistsRes, executionsRes] = await Promise.all([
    service.from('orders').select('*').eq('id', id).single(),
    service.from('order_documents').select('*').eq('order_id', id).order('created_at', { ascending: false }),
    service.from('order_checklists').select('*').eq('order_id', id).order('sequence', { ascending: true }),
    service.from('checklist_executions').select('id, order_checklist_id, is_completed, status, completed_at, completed_by').eq('order_id', id),
  ])

  if (orderRes.error) {
    return NextResponse.json({ error: orderRes.error.message }, { status: 404 })
  }

  // Build a map of order_checklist_id -> execution row so we can merge real completion status
  const execMap: Record<string, { id: string; is_completed: boolean; status: string; completed_at: string | null; completed_by: string | null }> = {}
  for (const exec of (executionsRes.data ?? [])) {
    if (exec.order_checklist_id) {
      execMap[exec.order_checklist_id] = {
        id: exec.id,
        is_completed: exec.is_completed ?? false,
        status: exec.status ?? 'pending',
        completed_at: exec.completed_at ?? null,
        completed_by: exec.completed_by ?? null,
      }
    }
  }

  // Merge: if an execution exists for this checklist row, use its completion state + expose execution_id
  const mergedChecklists = (checklistsRes.data ?? []).map((cl: any) => {
    const exec = execMap[cl.id]
    if (exec) {
      return {
        ...cl,
        completed: exec.is_completed,
        execution_status: exec.status,
        completed_at: exec.completed_at ?? cl.completed_at,
        completed_by: exec.completed_by ?? cl.completed_by,
        execution_id: exec.id,
      }
    }
    return cl
  })

  // Look up display names for everyone who completed a checklist item, so the
  // UI can show "Completed by <name>" alongside the timestamp instead of just
  // a raw user id (or nothing at all).
  const completedByIds = Array.from(
    new Set(mergedChecklists.map((cl: any) => cl.completed_by).filter(Boolean)),
  ) as string[]

  let namesById: Record<string, string> = {}
  if (completedByIds.length > 0) {
    const { data: profiles } = await service
      .from('profiles')
      .select('id, name')
      .in('id', completedByIds)
    namesById = Object.fromEntries((profiles ?? []).map((p: any) => [p.id, p.name]))
  }

  const checklistsWithNames = mergedChecklists.map((cl: any) => ({
    ...cl,
    completed_by_name: cl.completed_by ? (namesById[cl.completed_by] ?? null) : null,
  }))

  return NextResponse.json({
    order: orderRes.data,
    documents: documentsRes.data ?? [],
    checklists: checklistsWithNames,
  })
}

// PATCH /api/orders/[id]  — update stage / status
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json()
  const service = getServiceClient()

  const { data, error } = await service
    .from('orders')
    .update(body)
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ order: data })
}
