import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/routings/[id]/operations
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const service = getServiceClient()
  const { data, error } = await service
    .from('routing_operations')
    .select('*')
    .eq('routing_id', id)
    .order('seq_no', { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ operations: data })
}

// POST /api/routings/[id]/operations — add an operation
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json()

  if (!body.operation_code?.trim() || !body.operation_name?.trim()) {
    return NextResponse.json({ error: 'Operation Code and Name are required.' }, { status: 400 })
  }

  const service = getServiceClient()
  const { data, error } = await service
    .from('routing_operations')
    .insert({
      routing_id:       id,
      seq_no:           body.seq_no ?? 10,
      operation_code:   body.operation_code.trim(),
      operation_name:   body.operation_name.trim(),
      work_center_code: body.work_center_code?.trim() || null,
      work_center_id:   body.work_center_id || null,
      std_time_min:     body.std_time_min ?? 0,
      setup_time_min:   body.setup_time_min ?? 0,
      qc_checkpoint:    body.qc_checkpoint ?? false,
      outsource:        body.outsource ?? false,
      remarks:          body.remarks?.trim() || null,
      created_by:       user.id,
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ operation: data })
}

// PATCH /api/routings/[id]/operations — update an operation
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.op_id) return NextResponse.json({ error: 'op_id is required' }, { status: 400 })

  const { id } = await params
  const service = getServiceClient()
  const { op_id, ...fields } = body
  const { data, error } = await service
    .from('routing_operations')
    .update({ ...fields })
    .eq('id', op_id)
    .eq('routing_id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ operation: data })
}

// DELETE /api/routings/[id]/operations?op_id=xxx
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const { searchParams } = new URL(request.url)
  const opId = searchParams.get('op_id')
  if (!opId) return NextResponse.json({ error: 'op_id is required' }, { status: 400 })

  const service = getServiceClient()
  const { error } = await service
    .from('routing_operations')
    .delete()
    .eq('id', opId)
    .eq('routing_id', id)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
