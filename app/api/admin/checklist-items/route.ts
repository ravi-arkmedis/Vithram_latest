import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

async function verifyOwner(userId: string) {
  const service = getServiceClient()
  const { data } = await service
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .single()
  return data?.role === 'owner'
}

// GET /api/admin/checklist-items?department=...
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const department = searchParams.get('department')

  const service = getServiceClient()
  let query = service.from('checklist_items').select('*').order('sequence', { ascending: true })
  if (department) query = query.eq('department', department)

  const { data, error } = await query
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ items: data })
}

// POST /api/admin/checklist-items
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const isOwner = await verifyOwner(user.id)
  if (!isOwner) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await request.json()
  const { department, item, mandatory, sequence, eta_value, eta_unit } = body

  if (!department || !item) {
    return NextResponse.json({ error: 'department and item are required' }, { status: 400 })
  }

  const service = getServiceClient()
  const { data, error } = await service
    .from('checklist_items')
    .insert({
      department,
      item,
      mandatory: mandatory ?? false,
      sequence: sequence ?? 0,
      eta_value: eta_value ?? null,
      eta_unit: eta_unit ?? null,
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ item: data })
}

// PATCH /api/admin/checklist-items
// Body: { id, item, mandatory, sequence } for single-item edit
// Body: { reorder: [{ id, sequence }, ...] } for bulk reorder
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const isOwner = await verifyOwner(user.id)
  if (!isOwner) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await request.json()
  const service = getServiceClient()

  // Bulk reorder
  if (Array.isArray(body.reorder)) {
    const updates = body.reorder as Array<{ id: string; sequence: number }>
    const errors: string[] = []
    for (const { id, sequence } of updates) {
      const { error } = await service
        .from('checklist_items')
        .update({ sequence })
        .eq('id', id)
      if (error) errors.push(error.message)
    }
    if (errors.length) return NextResponse.json({ error: errors.join(', ') }, { status: 500 })
    return NextResponse.json({ success: true })
  }

  // Single edit
  const { id, item, mandatory, sequence, eta_value, eta_unit } = body
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })

  const updatePayload: Record<string, unknown> = {}
  if (item !== undefined) updatePayload.item = item
  if (mandatory !== undefined) updatePayload.mandatory = mandatory
  if (sequence !== undefined) updatePayload.sequence = sequence
  if (eta_value !== undefined) updatePayload.eta_value = eta_value
  if (eta_unit !== undefined) updatePayload.eta_unit = eta_unit

  const { data, error } = await service
    .from('checklist_items')
    .update(updatePayload)
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ item: data })
}

// DELETE /api/admin/checklist-items?id=...
export async function DELETE(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const isOwner = await verifyOwner(user.id)
  if (!isOwner) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { searchParams } = new URL(request.url)
  const id = searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })

  const service = getServiceClient()
  const { error } = await service.from('checklist_items').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ success: true })
}
