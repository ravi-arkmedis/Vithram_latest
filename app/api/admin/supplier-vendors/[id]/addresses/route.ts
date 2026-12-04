import { createClient } from '@/lib/supabase/server'
import { hasMasterDataAccess } from '@/lib/master-data-access'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

// Saved addresses (locations) of one Supplier / Vendor Master record.
//   GET    - any signed-in user (the PO screen reads these)
//   POST / PATCH / DELETE - owner only; this is the single place addresses are maintained

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

async function requireUser(requireOwner: boolean) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  if (requireOwner) {
    // Read the role with the service client (same as the parent supplier-vendors route);
    // the signed-in client can be blocked by RLS on profiles and wrongly report "not owner".
    const { data: profile } = await getServiceClient().from('profiles').select('role').eq('id', user.id).maybeSingle()
    if (profile?.role !== 'owner' && !(await hasMasterDataAccess(getServiceClient(), user.id))) {
      return { error: NextResponse.json({ error: 'Only the owner or users with Master Data access can manage supplier addresses' }, { status: 403 }) }
    }
  }
  return { user }
}

const FIELDS = ['label', 'address_line1', 'address_line2', 'city', 'state', 'pincode', 'country'] as const

function pickFields(body: Record<string, any>) {
  const out: Record<string, string | null> = {}
  for (const f of FIELDS) {
    if (f in body) {
      const v = typeof body[f] === 'string' ? body[f].trim() : ''
      out[f] = v === '' ? null : v
    }
  }
  return out
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireUser(false)
  if (auth.error) return auth.error
  const { id } = await params

  const { data, error } = await getServiceClient()
    .from('supplier_vendor_addresses')
    .select('*')
    .eq('supplier_id', id)
    .eq('status', 'active')
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ addresses: data ?? [] })
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireUser(true)
  if (auth.error) return auth.error
  const { id } = await params
  const body = await request.json()
  const fields = pickFields(body)

  if (!fields.label) return NextResponse.json({ error: 'Location name is required' }, { status: 400 })
  if (!fields.address_line1) return NextResponse.json({ error: 'Address line 1 is required' }, { status: 400 })

  const service = getServiceClient()
  const { count } = await service
    .from('supplier_vendor_addresses')
    .select('id', { count: 'exact', head: true })
    .eq('supplier_id', id)
    .eq('status', 'active')

  // The first address is always the default; later ones only if asked.
  const makeDefault = (count ?? 0) === 0 || body.is_default === true
  if (makeDefault) {
    await service.from('supplier_vendor_addresses').update({ is_default: false }).eq('supplier_id', id).eq('is_default', true)
  }

  const { data, error } = await service
    .from('supplier_vendor_addresses')
    .insert({ supplier_id: id, ...fields, country: fields.country ?? 'India', is_default: makeDefault })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ address: data })
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireUser(true)
  if (auth.error) return auth.error
  const { id } = await params
  const body = await request.json()
  if (!body.address_id) return NextResponse.json({ error: 'address_id is required' }, { status: 400 })

  const fields = pickFields(body)
  if ('label' in fields && !fields.label) return NextResponse.json({ error: 'Location name is required' }, { status: 400 })
  if ('address_line1' in fields && !fields.address_line1) return NextResponse.json({ error: 'Address line 1 is required' }, { status: 400 })

  const service = getServiceClient()
  if (body.is_default === true) {
    await service
      .from('supplier_vendor_addresses')
      .update({ is_default: false })
      .eq('supplier_id', id)
      .eq('is_default', true)
      .neq('id', body.address_id)
  }

  const update: Record<string, any> = { ...fields }
  if (body.is_default === true) update.is_default = true

  const { data, error } = await service
    .from('supplier_vendor_addresses')
    .update(update)
    .eq('id', body.address_id)
    .eq('supplier_id', id)
    .select()
    .maybeSingle()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'Address not found' }, { status: 404 })
  return NextResponse.json({ address: data })
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireUser(true)
  if (auth.error) return auth.error
  const { id } = await params
  const addressId = new URL(request.url).searchParams.get('address_id')
  if (!addressId) return NextResponse.json({ error: 'address_id is required' }, { status: 400 })

  const service = getServiceClient()
  const { data: removed, error } = await service
    .from('supplier_vendor_addresses')
    .delete()
    .eq('id', addressId)
    .eq('supplier_id', id)
    .select('is_default')
    .maybeSingle()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Removing the default promotes the oldest remaining address so one default always exists.
  if (removed?.is_default) {
    const { data: next } = await service
      .from('supplier_vendor_addresses')
      .select('id')
      .eq('supplier_id', id)
      .eq('status', 'active')
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle()
    if (next) await service.from('supplier_vendor_addresses').update({ is_default: true }).eq('id', next.id)
  }
  return NextResponse.json({ success: true })
}
