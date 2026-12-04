import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { loadWoOperationFlow } from '@/lib/wo-operation-flow'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// GET /api/work-orders/[id]/operation-flow — the released Work Order's fixed operations with their linked
// Job Orders, returns and QC results. Strictly read-only; it never reads the Component Routing Master.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'Invalid Work Order id.' }, { status: 400 })

  const service = createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const { data: wo, error } = await service.from('work_orders').select('*').eq('id', id).single()
  if (error || !wo) return NextResponse.json({ error: error?.message ?? 'Work Order not found.' }, { status: 404 })

  try {
    return NextResponse.json({ flow: await loadWoOperationFlow(service, wo) })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? 'The operation records could not be read.' }, { status: 500 })
  }
}
