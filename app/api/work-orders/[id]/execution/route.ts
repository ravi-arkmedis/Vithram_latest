import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { evaluateShortClose, loadWoExecution, syncWoDerived } from '@/lib/wo-execution'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// GET /api/work-orders/[id]/execution — Work Order-wide Qty Completed / In Process / Pending with the
// source rows behind them, and whether Close Without Replacement is available. Read-only for the user;
// it only keeps the Work Order's own Completed Qty / status in step with the derived result.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'Invalid Work Order id.' }, { status: 400 })

  const service = getServiceClient()
  const { data: wo, error } = await service.from('work_orders').select('*').eq('id', id).single()
  if (error || !wo) return NextResponse.json({ error: error?.message ?? 'Work Order not found.' }, { status: 404 })

  try {
    const execution = await loadWoExecution(service, wo)
    const synced = await syncWoDerived(service, wo, execution)
    const current = { ...wo, status: synced.status, completed_qty: synced.completed_qty }
    return NextResponse.json({
      execution,
      shortClose: evaluateShortClose(current, execution),
      workOrder: {
        status: current.status,
        completed_qty: execution.applicable ? execution.completed_qty : Number(wo.completed_qty ?? 0),
        short_closed: wo.short_closed === true,
        closed_short_qty: Number(wo.closed_short_qty ?? 0),
      },
    })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? 'Could not read the Work Order progress.' }, { status: 500 })
  }
}
