import { NextResponse } from 'next/server'
import { requireStoresAccess } from '@/lib/stores/access'
import { getServiceClient, getSessionUser } from '@/lib/qc/raw-material-testing-server'
import { ADDL_SETUP_HINT, ADDL_UUID, loadAdditionalRequests, todayIst } from '@/lib/wo-additional-material'

/**
 * GET /api/stores/issue-requests/[woId]/additional
 * Strictly read-only. The additional material requests Production raised on this Work Order (Pending, Issued, Cancelled),
 * the original issue's date and the Heat each material was originally issued from. Nothing is reserved or issued here.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ woId: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const service = getServiceClient()
  const denied = await requireStoresAccess(service, user.id)
  if (denied) return denied

  const { woId } = await params
  if (!ADDL_UUID.test(woId)) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  const { data: wo, error: woError } = await service.from('work_orders').select('id, status').eq('id', woId).maybeSingle()
  if (woError) return NextResponse.json({ error: `The Work Order could not be read: ${woError.message}` }, { status: 500 })
  if (!wo || String(wo.status ?? '').trim().toLowerCase() === 'draft') {
    return NextResponse.json({ error: 'This Work Order is not available as a Stores request.' }, { status: 404 })
  }

  const loaded = await loadAdditionalRequests(service, woId)
  if (loaded.setup_required) return NextResponse.json({ setup_required: true, message: ADDL_SETUP_HINT })
  if (loaded.error) return NextResponse.json({ error: loaded.error }, { status: 500 })

  const { data: issue, error: issueError } = await service
    .from('stores_wo_issues')
    .select('id, issue_date')
    .eq('work_order_id', woId)
    .maybeSingle()
  if (issueError) return NextResponse.json({ error: `The original issue could not be read: ${issueError.message}` }, { status: 500 })

  const originalHeats: Record<string, string[]> = {}
  if (issue) {
    const { data: lines, error: linesError } = await service
      .from('stores_wo_issue_lines')
      .select('inventory_item_id, heat_no')
      .eq('issue_id', issue.id)
    if (linesError) return NextResponse.json({ error: `The original issue lines could not be read: ${linesError.message}` }, { status: 500 })
    for (const l of lines ?? []) {
      const key = String(l.inventory_item_id)
      const heat = String(l.heat_no ?? '').trim()
      if (heat && !(originalHeats[key] ?? []).includes(heat)) originalHeats[key] = [...(originalHeats[key] ?? []), heat]
    }
  }

  return NextResponse.json({
    setup_required: false,
    wo_status: wo.status ?? null,
    original_issued: !!issue,
    original_issue_date: issue?.issue_date ?? null,
    original_heats: originalHeats,
    today: todayIst(),
    requests: loaded.requests,
  })
}
