import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { resolveRoutingComponent } from '@/lib/component-routing-rules'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// POST /api/component-routings — create a component routing header
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()

  const service = getServiceClient()

  // The component must be an eligible Inventory Item; its saved code / name / category come from Inventory.
  if (!body.component_id) {
    return NextResponse.json({ error: 'Select a Component from Inventory.' }, { status: 400 })
  }
  const resolved = await resolveRoutingComponent(service, String(body.component_id))
  if ('error' in resolved) return NextResponse.json({ error: resolved.error }, { status: resolved.status })

  const { data, error } = await service
    .from('component_routings')
    .insert({
      routing_code:       '',   // trigger will fill CROUT-XXXX
      component_code:     resolved.component.code,
      component_id:       resolved.component.id,
      component_name:     resolved.component.name,
      component_category: resolved.component.category,
      revision:           body.revision?.trim() || null,
      routing_desc:       body.routing_desc?.trim() || null,
      effective_from:     body.effective_from || null,
      effective_to:       body.effective_to || null,
      status:             body.status || 'Active',
      priority:           body.priority || 'Normal',
      notes:              body.notes?.trim() || null,
      created_by:         user.id,
      updated_by:         user.id,
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ routing: data, routing_id: data.id, routing_code: data.routing_code })
}

// GET /api/component-routings — list all component routings
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const { data, error } = await service
    .from('component_routings')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ routings: data })
}

// DELETE /api/component-routings?id=… — delete a routing and its operations.
// Blocked when any Work Order has used this routing, so frozen Work Order data keeps its source.
export async function DELETE(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const id = new URL(request.url).searchParams.get('id')?.trim()
  if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 })

  const service = getServiceClient()

  const { count, error: usageError } = await service
    .from('work_orders')
    .select('id', { count: 'exact', head: true })
    .eq('routing_id', id)
  if (usageError) return NextResponse.json({ error: usageError.message }, { status: 500 })
  if ((count ?? 0) > 0) {
    return NextResponse.json(
      { error: `This routing is used by ${count} Work Order(s) and cannot be deleted. Set its status to Inactive instead.` },
      { status: 409 },
    )
  }

  const { error } = await service.from('component_routings').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

// PATCH /api/component-routings — update component routing header
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.id) return NextResponse.json({ error: 'id is required' }, { status: 400 })

  const service = getServiceClient()
  const { id, ...fields } = body

  // Re-validate the component only when it actually changes, so an older routing whose Item is
  // no longer eligible stays editable without silently re-pointing it.
  const { data: current, error: currentError } = await service
    .from('component_routings')
    .select('component_id')
    .eq('id', id)
    .maybeSingle()
  if (currentError) return NextResponse.json({ error: currentError.message }, { status: 500 })
  if (!current) return NextResponse.json({ error: 'Routing not found.' }, { status: 404 })

  if (fields.component_id !== undefined) {
    if (fields.component_id && fields.component_id === current.component_id) {
      delete fields.component_code
      delete fields.component_name
      delete fields.component_category
    } else if (fields.component_id) {
      const resolved = await resolveRoutingComponent(service, String(fields.component_id))
      if ('error' in resolved) return NextResponse.json({ error: resolved.error }, { status: resolved.status })
      fields.component_id = resolved.component.id
      fields.component_code = resolved.component.code
      fields.component_name = resolved.component.name
      fields.component_category = resolved.component.category
    } else if (current.component_id) {
      return NextResponse.json({ error: 'Select a Component from Inventory.' }, { status: 400 })
    }
  }

  const { data, error } = await service
    .from('component_routings')
    .update({ ...fields, updated_by: user.id })
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ routing: data })
}
