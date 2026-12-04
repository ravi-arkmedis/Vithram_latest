import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/assembly/operations?assembly_order_id=xxx
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const assembly_order_id = searchParams.get('assembly_order_id')
  if (!assembly_order_id) return NextResponse.json({ error: 'assembly_order_id required' }, { status: 400 })

  const service = getServiceClient()
  const { data, error } = await service
    .from('assembly_operations')
    .select('*')
    .eq('assembly_order_id', assembly_order_id)
    .order('seq_no', { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ operations: data ?? [] })
}

// POST /api/assembly/operations — create or upsert an operation
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const service = getServiceClient()

  const { data, error } = await service
    .from('assembly_operations')
    .insert({ ...body, created_by: user.id, updated_by: user.id })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ operation: data }, { status: 201 })
}

// PATCH /api/assembly/operations — update operation (start/complete/log qty/assign)
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.id) return NextResponse.json({ error: 'id required' }, { status: 400 })

  const service = getServiceClient()
  const { id, ...fields } = body

  const { data, error } = await service
    .from('assembly_operations')
    .update({ ...fields, updated_by: user.id })
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ operation: data })
}

// DELETE /api/assembly/operations?id=xxx — delete a single operation row
export async function DELETE(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const id = searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })

  // Guard: do not allow deleting operations that are already started or completed
  const service = getServiceClient()
  const { data: existing } = await service
    .from('assembly_operations')
    .select('status')
    .eq('id', id)
    .single()

  if (existing && ['In Progress', 'Completed'].includes(existing.status)) {
    return NextResponse.json(
      { error: 'Cannot delete an operation that is already In Progress or Completed.' },
      { status: 409 },
    )
  }

  const { error } = await service
    .from('assembly_operations')
    .delete()
    .eq('id', id)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ deleted: true })
}
