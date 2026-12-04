import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// POST /api/dispatch/serials — add a serial number row
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.dispatch_order_id) return NextResponse.json({ error: 'dispatch_order_id required' }, { status: 400 })
  if (!body.serial_no)         return NextResponse.json({ error: 'serial_no required' }, { status: 400 })

  const service = getServiceClient()
  const { data, error } = await service
    .from('dispatch_serial_numbers')
    .insert({
      dispatch_order_id: body.dispatch_order_id,
      serial_no:         body.serial_no,
      product:           body.product        ?? null,
      test_report_no:    body.test_report_no  ?? null,
      qc_status:         body.qc_status       ?? 'Approved',
      item_status:       body.item_status     ?? 'Dispatched',
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ serial: data }, { status: 201 })
}

// PATCH /api/dispatch/serials — update a serial number row
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.id) return NextResponse.json({ error: 'id required' }, { status: 400 })

  const service = getServiceClient()
  const { id, ...fields } = body
  const { data, error } = await service
    .from('dispatch_serial_numbers')
    .update(fields)
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ serial: data })
}

// DELETE /api/dispatch/serials?id=... — delete a serial number row
export async function DELETE(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const id = new URL(request.url).searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })

  const service = getServiceClient()
  const { error } = await service.from('dispatch_serial_numbers').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
