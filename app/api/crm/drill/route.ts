import { NextResponse } from 'next/server'
import { dbError, requireCrm } from '@/lib/crm/server'
import { parseFilters } from '@/lib/crm/filters'
import { dbFailureOf, drill, loadDataset } from '@/lib/crm/metrics'

// GET /api/crm/drill?metric=...&month=&salesManagerId=&channel=&region=
// Returns the records behind a dashboard number, with the same filters applied.
export async function GET(request: Request) {
  const auth = await requireCrm()
  if (auth.res) return auth.res
  const { ctx, service } = auth

  const params = new URL(request.url).searchParams
  const f = parseFilters(params, ctx)
  try {
    const ds = await loadDataset(service, ctx, f)
    const result = drill(ds, params.get('metric') ?? '')
    if (!result) return NextResponse.json({ error: 'Unknown metric' }, { status: 400 })
    return NextResponse.json(result)
  } catch (err) {
    const failure = dbFailureOf(err)
    if (failure) return dbError(failure)
    console.error('[v0] CRM drill error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
