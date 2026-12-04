import { createClient } from '@/lib/supabase/server'
import { hasMasterDataAccess } from '@/lib/master-data-access'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

const DUPLICATE_CODE_MESSAGE = 'Operation Code already exists. Enter a different code.'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function getCallerRole(service: any, userId: string) {
  const { data } = await service
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .single()
  return (data as { role: string } | null)?.role ?? null
}

// GET /api/admin/operations — all authenticated users
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const { data, error } = await service
    .from('operations_master')
    .select('*')
    .order('operation_code', { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ operations: data })
}

// POST /api/admin/operations — owner only
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const role = await getCallerRole(service, user.id)
  if (role !== 'owner' && !(await hasMasterDataAccess(service, user.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await request.json()
  const { operation_code, operation_name, category, description, status } = body

  if (!operation_code?.trim() || !operation_name?.trim()) {
    return NextResponse.json({ error: 'Operation Code and Operation Name are required.' }, { status: 400 })
  }

  const { data: existing } = await service
    .from('operations_master')
    .select('id')
    .ilike('operation_code', operation_code.trim().replace(/[\\%_]/g, (c: string) => `\\${c}`))
    .limit(1)
  if (existing && existing.length > 0) {
    return NextResponse.json({ error: DUPLICATE_CODE_MESSAGE }, { status: 409 })
  }

  const { data, error } = await service
    .from('operations_master')
    .insert({
      operation_code: operation_code.trim(),
      operation_name: operation_name.trim(),
      category: category?.trim() ?? null,
      description: description?.trim() ?? null,
      status: status || 'active',
      created_by: user.id,
    })
    .select()
    .single()

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json({ error: DUPLICATE_CODE_MESSAGE }, { status: 409 })
    }
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ operation: data })
}

// PATCH /api/admin/operations — owner only
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const role = await getCallerRole(service, user.id)
  if (role !== 'owner' && !(await hasMasterDataAccess(service, user.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await request.json()
  const { id, operation_code, operation_name, category, description, status } = body

  if (!id) return NextResponse.json({ error: 'id is required.' }, { status: 400 })
  if (!operation_code?.trim() || !operation_name?.trim()) {
    return NextResponse.json({ error: 'Operation Code and Operation Name are required.' }, { status: 400 })
  }

  const { data: existing } = await service
    .from('operations_master')
    .select('id')
    .ilike('operation_code', operation_code.trim().replace(/[\\%_]/g, (c: string) => `\\${c}`))
    .neq('id', id)
    .limit(1)
  if (existing && existing.length > 0) {
    return NextResponse.json({ error: DUPLICATE_CODE_MESSAGE }, { status: 409 })
  }

  const { error } = await service
    .from('operations_master')
    .update({
      operation_code: operation_code.trim(),
      operation_name: operation_name.trim(),
      category: category?.trim() ?? null,
      description: description?.trim() ?? null,
      status: status || 'active',
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json({ error: DUPLICATE_CODE_MESSAGE }, { status: 409 })
    }
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}

// DELETE /api/admin/operations?id=... — owner only
export async function DELETE(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const role = await getCallerRole(service, user.id)
  if (role !== 'owner' && !(await hasMasterDataAccess(service, user.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { searchParams } = new URL(request.url)
  const id = searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'id is required.' }, { status: 400 })

  const { error } = await service.from('operations_master').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ success: true })
}
