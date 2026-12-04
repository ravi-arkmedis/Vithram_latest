import { createClient } from '@/lib/supabase/server'
import { hasMasterDataAccess } from '@/lib/master-data-access'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { validateGstin } from '@/lib/gstin'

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

// GET /api/admin/customers — all authenticated users can list customers
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const { data, error } = await service
    .from('customer_master')
    .select('*')
    .order('customer_code', { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ customers: data })
}

// POST /api/admin/customers — owner only
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const role = await getCallerRole(service, user.id)
  if (role !== 'owner' && !(await hasMasterDataAccess(service, user.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await request.json()
  const {
    customer_code, customer_name, gstin,
    billing_address, shipping_address,
    contact_name, contact_email, contact_mobile,
    payment_terms, status,
  } = body

  if (!customer_code?.trim() || !customer_name?.trim()) {
    return NextResponse.json({ error: 'Customer Code and Customer Name are required.' }, { status: 400 })
  }

  const trimmedGstin = gstin?.trim() ? gstin.trim().toUpperCase() : null
  let gstinVerified = false
  if (trimmedGstin) {
    const result = validateGstin(trimmedGstin)
    if (!result.valid) {
      return NextResponse.json({ error: `GSTIN could not be verified: ${result.message}` }, { status: 400 })
    }
    gstinVerified = true
  }

  const { data, error } = await service
    .from('customer_master')
    .insert({
      customer_code: customer_code.trim(),
      customer_name: customer_name.trim(),
      gstin: trimmedGstin,
      gstin_verified: gstinVerified,
      billing_address: billing_address?.trim() || null,
      shipping_address: shipping_address?.trim() || null,
      contact_name: contact_name?.trim() || null,
      contact_email: contact_email?.trim() || null,
      contact_mobile: contact_mobile?.trim() || null,
      payment_terms: payment_terms?.trim() || null,
      status: status || 'active',
      created_by: user.id,
    })
    .select()
    .single()

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json({ error: 'Customer Code already exists.' }, { status: 409 })
    }
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ customer: data })
}

// PATCH /api/admin/customers — owner only, update by id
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

  // Status-only update (deactivate/reactivate) — skip full validation.
  if (body.statusOnly) {
    const { error } = await service
      .from('customer_master')
      .update({ status: body.status, updated_at: new Date().toISOString() })
      .eq('id', id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true })
  }

  const {
    customer_code, customer_name, gstin,
    billing_address, shipping_address,
    contact_name, contact_email, contact_mobile,
    payment_terms, status,
  } = body

  if (!customer_code?.trim() || !customer_name?.trim()) {
    return NextResponse.json({ error: 'Customer Code and Customer Name are required.' }, { status: 400 })
  }

  const trimmedGstin = gstin?.trim() ? gstin.trim().toUpperCase() : null
  let gstinVerified = false
  if (trimmedGstin) {
    const result = validateGstin(trimmedGstin)
    if (!result.valid) {
      return NextResponse.json({ error: `GSTIN could not be verified: ${result.message}` }, { status: 400 })
    }
    gstinVerified = true
  }

  const { error } = await service
    .from('customer_master')
    .update({
      customer_code: customer_code.trim(),
      customer_name: customer_name.trim(),
      gstin: trimmedGstin,
      gstin_verified: gstinVerified,
      billing_address: billing_address?.trim() || null,
      shipping_address: shipping_address?.trim() || null,
      contact_name: contact_name?.trim() || null,
      contact_email: contact_email?.trim() || null,
      contact_mobile: contact_mobile?.trim() || null,
      payment_terms: payment_terms?.trim() || null,
      status: status || 'active',
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json({ error: 'Customer Code already exists.' }, { status: 409 })
    }
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}
