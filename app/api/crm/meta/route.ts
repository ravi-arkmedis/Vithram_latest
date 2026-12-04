import { NextResponse } from 'next/server'
import { isMissingSchema, requireCrm } from '@/lib/crm/server'

// GET /api/crm/meta — current user + lookup lists used by every CRM form and filter.
export async function GET() {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth

  const [profilesRes, customersRes, productsRes, distRes, visitRegionRes] = await Promise.all([
    service.from('profiles').select('id, name, role').order('name'),
    service.from('customer_master').select('id, customer_code, customer_name, billing_address, contact_name, contact_mobile, contact_email, gstin').eq('status', 'active').order('customer_name').limit(3000),
    service.from('product_master').select('id, product_code, product_name, product_family, uom').eq('status', 'active').order('product_name').limit(3000),
    service.from('crm_distributors').select('*').order('name'),
    service.from('crm_visits').select('region').not('region', 'is', null).limit(2000),
  ])

  const setupRequired = isMissingSchema(distRes.error)
  const profiles = profilesRes.data ?? []
  const salesManagers = profiles.filter((p) => p.role === 'sales' || p.id === ctx.userId)
  const allDistributors = distRes.data ?? []
  const distributors =
    ctx.level === 'sales_manager' ? allDistributors.filter((d) => d.assigned_sales_manager_id === ctx.userId) : allDistributors

  const regions = Array.from(
    new Set([...distributors.map((d) => d.region), ...(visitRegionRes.data ?? []).map((v) => v.region)].filter(Boolean) as string[]),
  ).sort()

  return NextResponse.json({
    setupRequired,
    me: { id: ctx.userId, name: ctx.name, role: ctx.role, level: ctx.level },
    salesManagers: ctx.level === 'sales_manager' ? salesManagers.filter((p) => p.id === ctx.userId) : salesManagers,
    users: profiles,
    customers: customersRes.data ?? [],
    products: productsRes.data ?? [],
    distributors,
    regions,
  })
}
