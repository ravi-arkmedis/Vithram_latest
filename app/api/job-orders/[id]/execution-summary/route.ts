import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { loadJoExecutionQuantities } from '@/lib/job-order-execution'

// GET /api/job-orders/[id]/execution-summary: read-only live execution quantities of a saved Job Order
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
  try {
    const summary = await loadJoExecutionQuantities(service, id)
    if (!summary) return NextResponse.json({ error: 'Job order not found.' }, { status: 404 })
    return NextResponse.json({ summary }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? 'Could not load execution quantities.' }, { status: 500 })
  }
}
