import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { requireStoresAccess } from '@/lib/stores/access'
import { loadProductionReturns, loadProductionReturnEvents } from '@/lib/stores/production-returns'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// GET /api/stores/receiving/production-returns/[returnId] — read-only source details for one saved return,
// re-read from the saved records every time so an older open list never shows stale status.
export async function GET(_req: Request, { params }: { params: Promise<{ returnId: string }> }) {
  const { returnId } = await params
  if (!UUID.test(returnId)) return NextResponse.json({ error: 'Invalid return.' }, { status: 400 })

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const denied = await requireStoresAccess(service, user.id)
  if (denied) return denied

  try {
    const [row] = await loadProductionReturns(service, returnId)
    if (!row) return NextResponse.json({ error: 'This Production return was not found.' }, { status: 404 })
    const history = await loadProductionReturnEvents(service, returnId)
    return NextResponse.json({ return: row, events: history.events, history_unavailable: history.unavailable })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Unknown error' }, { status: 500 })
  }
}
