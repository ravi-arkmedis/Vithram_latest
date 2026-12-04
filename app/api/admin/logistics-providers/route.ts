import { createClient } from '@/lib/supabase/server'
import { hasMasterDataAccess } from '@/lib/master-data-access'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

async function getCallerRole(supabase: ReturnType<typeof createServiceClient>, userId: string) {
  const { data } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .single()
  return data?.role ?? null
}

// GET /api/admin/logistics-providers — all authenticated users can list
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const { data, error } = await service
    .from('logistics_provider_master')
    .select('*')
    .order('code', { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ providers: data })
}

// POST /api/admin/logistics-providers — owner only
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const role = await getCallerRole(service, user.id)
  if (role !== 'owner' && !(await hasMasterDataAccess(service, user.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await request.json()
  const { code, name, mode_of_operation, contact_person, phone, email, payment_type, status } = body

  if (!code?.trim() || !name?.trim()) {
    return NextResponse.json({ error: 'Code and Name are required.' }, { status: 400 })
  }

  const { data, error } = await service
    .from('logistics_provider_master')
    .insert({
      code: code.trim(),
      name: name.trim(),
      mode_of_operation: mode_of_operation?.trim() || null,
      contact_person: contact_person?.trim() || null,
      phone: phone?.trim() || null,
      email: email?.trim() || null,
      payment_type: payment_type?.trim() || null,
      status: status || 'active',
      created_by: user.id,
    })
    .select()
    .single()

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json({ error: 'Code already exists.' }, { status: 409 })
    }
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ provider: data })
}

// PATCH /api/admin/logistics-providers — owner only, update by id
// Also used for the deactivate / reactivate action (status-only update).
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const role = await getCallerRole(service, user.id)
  if (role !== 'owner' && !(await hasMasterDataAccess(service, user.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await request.json()
  const { id } = body
  if (!id) return NextResponse.json({ error: 'id is required.' }, { status: 400 })

  if (body.statusOnly) {
    const { error } = await service
      .from('logistics_provider_master')
      .update({ status: body.status, updated_at: new Date().toISOString() })
      .eq('id', id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true })
  }

  const { code, name, mode_of_operation, contact_person, phone, email, payment_type, status } = body

  if (!code?.trim() || !name?.trim()) {
    return NextResponse.json({ error: 'Code and Name are required.' }, { status: 400 })
  }

  const { error } = await service
    .from('logistics_provider_master')
    .update({
      code: code.trim(),
      name: name.trim(),
      mode_of_operation: mode_of_operation?.trim() || null,
      contact_person: contact_person?.trim() || null,
      phone: phone?.trim() || null,
      email: email?.trim() || null,
      payment_type: payment_type?.trim() || null,
      status: status || 'active',
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json({ error: 'Code already exists.' }, { status: 409 })
    }
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}
