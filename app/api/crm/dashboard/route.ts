import { NextResponse } from 'next/server'
import { dbError, requireCrm } from '@/lib/crm/server'
import { parseFilters } from '@/lib/crm/filters'
import { dbFailureOf, loadDataset, summarize } from '@/lib/crm/metrics'

// GET /api/crm/dashboard?month=YYYY-MM&salesManagerId=&channel=&region=
export async function GET(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth

  const f = parseFilters(new URL(request.url).searchParams, ctx)
  try {
    const ds = await loadDataset(service, ctx, f)
    return NextResponse.json(summarize(ds, f.salesManagerId))
  } catch (err) {
    const failure = dbFailureOf(err)
    if (failure) return dbError(failure)
    console.error('[v0] CRM dashboard error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
