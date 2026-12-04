import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// POST /api/dispatch/accessories — add an accessory row
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.dispatch_order_id) return NextResponse.json({ error: 'dispatch_order_id required' }, { status: 400 })
  if (!body.item_description)  return NextResponse.json({ error: 'item_description required' }, { status: 400 })

  const service = getServiceClient()
  const { data, error } = await service
    .from('dispatch_accessories')
    .insert({
      dispatch_order_id: body.dispatch_order_id,
      item_description:  body.item_description,
      serial_no:         body.serial_no   ?? null,
      batch_lot_no:      body.batch_lot_no ?? null,
      quantity:          body.quantity     ?? 1,
      uom:               body.uom          ?? 'Nos',
      status:            body.status       ?? 'Included',
      sort_order:        body.sort_order   ?? 0,
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ accessory: data }, { status: 201 })
}

// PATCH /api/dispatch/accessories — update an accessory row
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.id) return NextResponse.json({ error: 'id required' }, { status: 400 })

  const service = getServiceClient()
  const { id, ...fields } = body
  const { data, error } = await service
    .from('dispatch_accessories')
    .update(fields)
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ accessory: data })
}

// DELETE /api/dispatch/accessories?id=... — delete an accessory row
export async function DELETE(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const id = new URL(request.url).searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })

  const service = getServiceClient()
  const { error } = await service.from('dispatch_accessories').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
