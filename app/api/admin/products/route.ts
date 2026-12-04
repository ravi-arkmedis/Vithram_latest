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

function toRate(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? n : null
}

async function getCallerRole(supabase: ReturnType<typeof createServiceClient>, userId: string) {
  const { data } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .single()
  return data?.role ?? null
}

// GET /api/admin/products — all authenticated users can list products
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const { data, error } = await service
    .from('product_master')
    .select('*')
    .order('product_code', { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Read-only BOM indicator: only actual saved STANDARD BOMs referencing the
  // exact product_master.id count. Do not match by name, family, product
  // revision, or the customized BOM's source_product_id.
  const productIdsWithBom = new Set<string>()
  const pageSize = 500
  for (let offset = 0; ; offset += pageSize) {
    const { data: bomRows, error: bomError } = await service
      .from('bom_master')
      .select('id, product_id')
      .eq('bom_kind', 'standard')
      .not('product_id', 'is', null)
      .order('id', { ascending: true })
      .range(offset, offset + pageSize - 1)

    if (bomError) {
      // Do not incorrectly display 'BOM not yet created' if the lookup fails.
      return NextResponse.json({ error: `Could not verify Product BOM status: ${bomError.message}` }, { status: 500 })
    }
    for (const bom of bomRows ?? []) if (bom.product_id) productIdsWithBom.add(bom.product_id)
    if ((bomRows ?? []).length < pageSize) break
  }

  return NextResponse.json({
    products: (data ?? []).map(product => ({
      ...product,
      bom_saved: productIdsWithBom.has(product.id),
    })),
  })
}

// POST /api/admin/products — owner only
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const role = await getCallerRole(service, user.id)
  if (role !== 'owner' && !(await hasMasterDataAccess(service, user.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await request.json()
  const { product_code, product_name, product_family, revision, uom, status, product_description, hsn_code, cgst_rate, sgst_rate, igst_rate } = body

  if (!product_code?.trim() || !product_name?.trim()) {
    return NextResponse.json({ error: 'Product Code and Product Name are required.' }, { status: 400 })
  }

  const { data, error } = await service
    .from('product_master')
    .insert({
      product_code: product_code.trim(),
      product_name: product_name.trim(),
      product_family: product_family?.trim() ?? null,
      revision: revision?.trim() ?? null,
      uom: uom?.trim() || 'Nos',
      status: status || 'active',
      product_description: product_description?.trim() || null,
      hsn_code: hsn_code?.trim() || null,
      cgst_rate: toRate(cgst_rate),
      sgst_rate: toRate(sgst_rate),
      igst_rate: toRate(igst_rate),
      created_by: user.id,
    })
    .select()
    .single()

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json({ error: 'Product Code already exists.' }, { status: 409 })
    }
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ product: data })
}

// PATCH /api/admin/products — owner only, update by id
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const role = await getCallerRole(service, user.id)
  if (role !== 'owner' && !(await hasMasterDataAccess(service, user.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await request.json()
  const { id, product_code, product_name, product_family, revision, uom, status, product_description, hsn_code, cgst_rate, sgst_rate, igst_rate } = body

  if (!id) return NextResponse.json({ error: 'id is required.' }, { status: 400 })
  if (!product_code?.trim() || !product_name?.trim()) {
    return NextResponse.json({ error: 'Product Code and Product Name are required.' }, { status: 400 })
  }

  const { error } = await service
    .from('product_master')
    .update({
      product_code: product_code.trim(),
      product_name: product_name.trim(),
      product_family: product_family?.trim() ?? null,
      revision: revision?.trim() ?? null,
      uom: uom?.trim() || 'Nos',
      status: status || 'active',
      product_description: product_description?.trim() || null,
      hsn_code: hsn_code?.trim() || null,
      cgst_rate: toRate(cgst_rate),
      sgst_rate: toRate(sgst_rate),
      igst_rate: toRate(igst_rate),
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json({ error: 'Product Code already exists.' }, { status: 409 })
    }
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}

// DELETE /api/admin/products?id=... — owner only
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

  const { error } = await service.from('product_master').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ success: true })
}
