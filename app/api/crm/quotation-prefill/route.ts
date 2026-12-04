import { NextResponse } from 'next/server'
import { dbError, isUuid, requireCrm } from '@/lib/crm/server'

type Row = Record<string, any>

// GET /api/crm/quotation-prefill?visitId=<uuid>
// Customer + product details from a CRM visit, used to prefill the existing quotation form.
export async function GET(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth

  const visitId = new URL(request.url).searchParams.get('visitId')
  if (!isUuid(visitId)) return NextResponse.json({ error: 'Visit id is required.' }, { status: 400 })

  const { data: visit, error } = await service
    .from('crm_visits')
    .select(
      '*, customer:customer_master(customer_name, billing_address, contact_name, contact_mobile, contact_email, gstin), products:crm_visit_products(kind, product:product_master(product_code, product_name, uom))',
    )
    .eq('id', visitId)
    .maybeSingle()
  if (error) return dbError(error)
  if (!visit) return NextResponse.json({ error: 'Visit not found.' }, { status: 404 })
  if (ctx.level === 'sales_manager' && visit.sales_manager_id !== ctx.userId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const c = visit.customer as Row | null
  const seen = new Set<string>()
  const rows = ((visit.products ?? []) as Row[])
    .filter((p) => p.product)
    .filter((p) => {
      const code = p.product.product_code
      if (seen.has(code)) return false
      seen.add(code)
      return true
    })
    .map((p) => ({ description: p.product.product_name, item_id: p.product.product_code, unit: p.product.uom ?? '' }))

  return NextResponse.json({
    visitId: visit.id,
    buyer: {
      buyer_name: c?.customer_name ?? visit.prospect_name ?? '',
      buyer_address: c?.billing_address ?? visit.location ?? '',
      buyer_contact_person: c?.contact_name ?? visit.contact_person ?? '',
      buyer_contact_no: c?.contact_mobile ?? '',
      buyer_email: c?.contact_email ?? '',
      buyer_gstin: c?.gstin ?? '',
    },
    rows,
  })
}
