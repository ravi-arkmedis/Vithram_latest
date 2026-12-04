import { NextResponse } from 'next/server'
import { dbError, isPrivileged, isUuid, num, requireCrm, str } from '@/lib/crm/server'

type Row = Record<string, any>

function cleanCategories(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean)
  if (typeof v === 'string') return v.split(',').map((x) => x.trim()).filter(Boolean)
  return []
}

// GET /api/crm/distributors — sales managers only see distributors assigned to them.
export async function GET() {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth

  let q = service.from('crm_distributors').select('*').order('name')
  if (ctx.level === 'sales_manager') q = q.eq('assigned_sales_manager_id', ctx.userId)
  const { data, error } = await q
  if (error) return dbError(error)

  const { data: profiles } = await service.from('profiles').select('id, name')
  const names: Record<string, string> = {}
  for (const p of profiles ?? []) names[p.id] = p.name
  return NextResponse.json({
    distributors: ((data ?? []) as Row[]).map((d) => ({ ...d, manager_name: names[d.assigned_sales_manager_id] ?? '—' })),
  })
}

// POST /api/crm/distributors — Admin / Management only
export async function POST(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth
  if (!isPrivileged(ctx)) return NextResponse.json({ error: 'Only Management or Admin can add distributors.' }, { status: 403 })

  const body = await request.json().catch(() => ({}))
  const name = str(body.name)
  if (!name) return NextResponse.json({ error: 'Distributor name is required.' }, { status: 400 })

  const { data, error } = await service
    .from('crm_distributors')
    .insert({
      name,
      contact_person: str(body.contact_person),
      mobile: str(body.mobile),
      email: str(body.email),
      region: str(body.region),
      assigned_sales_manager_id: isUuid(body.assigned_sales_manager_id) ? body.assigned_sales_manager_id : null,
      product_categories: cleanCategories(body.product_categories),
      status: body.status === 'inactive' ? 'inactive' : 'active',
      monthly_target: Math.max(0, num(body.monthly_target)),
      created_by: ctx.userId,
    })
    .select()
    .single()
  if (error) return dbError(error)
  return NextResponse.json({ distributor: data })
}

// PATCH /api/crm/distributors — { id, ...fields } Admin / Management only
export async function PATCH(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth
  if (!isPrivileged(ctx)) return NextResponse.json({ error: 'Only Management or Admin can edit distributors.' }, { status: 403 })

  const body = await request.json().catch(() => ({}))
  if (!isUuid(body.id)) return NextResponse.json({ error: 'Distributor id is required.' }, { status: 400 })

  const patch: Row = { updated_at: new Date().toISOString() }
  if (body.name !== undefined) {
    const name = str(body.name)
    if (!name) return NextResponse.json({ error: 'Distributor name is required.' }, { status: 400 })
    patch.name = name
  }
  for (const k of ['contact_person', 'mobile', 'email', 'region'] as const) if (body[k] !== undefined) patch[k] = str(body[k])
  if (body.assigned_sales_manager_id !== undefined) patch.assigned_sales_manager_id = isUuid(body.assigned_sales_manager_id) ? body.assigned_sales_manager_id : null
  if (body.product_categories !== undefined) patch.product_categories = cleanCategories(body.product_categories)
  if (body.status !== undefined) patch.status = body.status === 'inactive' ? 'inactive' : 'active'
  if (body.monthly_target !== undefined) patch.monthly_target = Math.max(0, num(body.monthly_target))

  const { data, error } = await service.from('crm_distributors').update(patch).eq('id', body.id).select().single()
  if (error) return dbError(error)
  return NextResponse.json({ distributor: data })
}
