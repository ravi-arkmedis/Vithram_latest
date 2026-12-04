import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { resolveRoutingOperation, resolveRoutingWorkCentre } from '@/lib/component-routing-rules'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/component-routings/[id]/operations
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
    .from('component_routing_operations')
    .select('*')
    .eq('routing_id', id)
    .order('seq_no', { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ operations: data })
}

// POST /api/component-routings/[id]/operations — add an operation.
// The Operation must be an Active Operations Master entry and the Work Centre must be Active and
// allow that Operation; the saved code / name come from the master, not from the request.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json()

  if (!body.operation_master_id) {
    return NextResponse.json({ error: 'Select an Operation from Operations Master.' }, { status: 400 })
  }
  if (!body.work_center_id) {
    return NextResponse.json({ error: 'Select a Work Centre for this operation.' }, { status: 400 })
  }

  const service = getServiceClient()

  const op = await resolveRoutingOperation(service, String(body.operation_master_id))
  if ('error' in op) return NextResponse.json({ error: op.error }, { status: op.status })
  const wc = await resolveRoutingWorkCentre(service, String(body.work_center_id), op.operation.code)
  if ('error' in wc) return NextResponse.json({ error: wc.error }, { status: wc.status })

  let seqNo = Number(body.seq_no)
  if (!Number.isInteger(seqNo) || seqNo < 1) {
    const { data: last } = await service
      .from('component_routing_operations')
      .select('seq_no')
      .eq('routing_id', id)
      .order('seq_no', { ascending: false })
      .limit(1)
    seqNo = Number(last?.[0]?.seq_no ?? 0) + 1
  }

  const { data, error } = await service
    .from('component_routing_operations')
    .insert({
      routing_id:          id,
      seq_no:              seqNo,
      operation_master_id: op.operation.id,
      operation_code:      op.operation.code,
      operation_name:      op.operation.name,
      work_center_code:    wc.workCentre.code,
      work_center_id:      wc.workCentre.id,
      std_time_min:        body.std_time_min ?? 0,
      setup_time_min:      body.setup_time_min ?? 0,
      qc_checkpoint:       body.qc_checkpoint ?? false,
      outsource:           body.outsource ?? false,
      remarks:             body.remarks?.trim() || null,
      created_by:          user.id,
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ operation: data })
}

const PLAIN_FIELDS = ['seq_no', 'std_time_min', 'setup_time_min', 'qc_checkpoint', 'outsource', 'remarks'] as const

// PATCH /api/component-routings/[id]/operations — update an operation.
// Operation / Work Centre are re-validated only when they actually change, so an older saved row
// that is now Inactive (or no longer mapped) stays readable and can still be re-sequenced.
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

  const { data: existing, error: loadError } = await service
    .from('component_routing_operations')
    .select('*')
    .eq('id', body.op_id)
    .eq('routing_id', id)
    .maybeSingle()
  if (loadError) return NextResponse.json({ error: loadError.message }, { status: 500 })
  if (!existing) return NextResponse.json({ error: 'Routing operation not found.' }, { status: 404 })

  const update: Record<string, unknown> = {}
  for (const key of PLAIN_FIELDS) {
    if (body[key] !== undefined) update[key] = key === 'remarks' ? (body.remarks?.trim() || null) : body[key]
  }

  const identityTouched =
    body.operation_master_id !== undefined || body.work_center_id !== undefined
  const nonSeqChange = Object.keys(update).some(k => k !== 'seq_no') || identityTouched

  if (!existing.operation_master_id && !body.operation_master_id && nonSeqChange) {
    return NextResponse.json(
      { error: 'This operation is not linked to Operations Master. Select the correct Operation before changing it.' },
      { status: 400 },
    )
  }

  const opChanged = !!body.operation_master_id && body.operation_master_id !== existing.operation_master_id
  const wcChanged = !!body.work_center_id && body.work_center_id !== existing.work_center_id

  let effectiveOpCode: string = existing.operation_code
  if (opChanged) {
    const op = await resolveRoutingOperation(service, String(body.operation_master_id))
    if ('error' in op) return NextResponse.json({ error: op.error }, { status: op.status })
    update.operation_master_id = op.operation.id
    update.operation_code = op.operation.code
    update.operation_name = op.operation.name
    effectiveOpCode = op.operation.code
  }

  if (opChanged || wcChanged) {
    const wcId = String(body.work_center_id || existing.work_center_id || '')
    if (!wcId) return NextResponse.json({ error: 'Select a Work Centre for this operation.' }, { status: 400 })
    const wc = await resolveRoutingWorkCentre(service, wcId, effectiveOpCode)
    if ('error' in wc) return NextResponse.json({ error: wc.error }, { status: wc.status })
    update.work_center_id = wc.workCentre.id
    update.work_center_code = wc.workCentre.code
  }

  if (Object.keys(update).length === 0) return NextResponse.json({ operation: existing })

  const { data, error } = await service
    .from('component_routing_operations')
    .update(update)
    .eq('id', body.op_id)
    .eq('routing_id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ operation: data })
}

// DELETE /api/component-routings/[id]/operations?op_id=xxx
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
    .from('component_routing_operations')
    .delete()
    .eq('id', opId)
    .eq('routing_id', id)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ operation: null, success: true })
}
