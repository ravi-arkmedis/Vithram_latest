import { NextResponse } from 'next/server'
import { dbError, requireCrm } from '@/lib/crm/server'

// GET /api/crm/quotations — latest quotations, for linking a forecast to an existing quotation.
export async function GET() {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { service } = auth

  const { data, error } = await service
    .from('sales_quotations')
    .select('id, sq_number, buyer_name, total_amount, order_id')
    .eq('is_latest', true)
    .order('created_at', { ascending: false })
    .limit(500)
  if (error) return dbError(error)
  return NextResponse.json({ quotations: data ?? [] })
}
