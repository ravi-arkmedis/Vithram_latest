import { NextResponse } from 'next/server'
import { requireStoresAccess } from '@/lib/stores/access'
import { getServiceClient, getSessionUser, isMissingObject } from '@/lib/qc/raw-material-testing-server'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CHUNK = 150
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase()
const round3 = (n: number) => Math.round(n * 1000) / 1000

const SETUP_HINT = 'Select Source needs database scripts 158, 159, 163, 165 and 168 to be run first.'

/**
 * GET /api/stores/issue-requests/[woId]/correct/sources?inventory_item_id=...
 * Read-only. Sources that may hold ONE saved issue line after a correction. The quantity and UOM come from the saved issue line.
 *  - The line's current source is always listed (marked is_current) so it can be retained: its own reservation reduces its free
 *    quantity, so it is not required to pass the free-quantity test. Available Qty is still the actual free stock.
 *  - Any other source is listed only when it is the Item's own, in the issued UOM, a Heat received into stock by Stores with Quality
 *    approval still in effect, and it alone has free quantity for the FULL issued quantity.
 * Nothing is reserved, released or changed here.
 */
export async function GET(req: Request, { params }: { params: Promise<{ woId: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const denied = await requireStoresAccess(service, user.id)
  if (denied) return denied

  const { woId } = await params
  const itemId = new URL(req.url).searchParams.get('inventory_item_id') ?? ''
  if (!UUID.test(woId) || !UUID.test(itemId)) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  const { data: issue, error: issueError } = await service.from('stores_wo_issues').select('id').eq('work_order_id', woId).maybeSingle()
  if (issueError) {
    return NextResponse.json({ error: isMissingObject(issueError) ? SETUP_HINT : `Unable to read the saved issue: ${issueError.message}` }, { status: 500 })
  }
  if (!issue) return NextResponse.json({ error: 'No material has been issued for this Work Order.' }, { status: 404 })

  const { data: line, error: lineError } = await service
    .from('stores_wo_issue_lines')
    .select('issued_qty, uom, stock_source_id')
    .eq('issue_id', issue.id)
    .eq('inventory_item_id', itemId)
    .maybeSingle()
  if (lineError) return NextResponse.json({ error: `Unable to read the saved issue line: ${lineError.message}` }, { status: 500 })
  if (!line) return NextResponse.json({ error: 'This material is not on the saved issue.' }, { status: 404 })

  const issuedQty = round3(Number(line.issued_qty))
  const uom = String(line.uom ?? '').trim()
  const currentId = line.stock_source_id as string

  const { data: balances, error: balError } = await service
    .from('inventory_stock_source_balances')
    .select('*')
    .eq('inventory_item_id', itemId)
    .order('posted_at', { ascending: true })
  if (balError) {
    return NextResponse.json({ error: isMissingObject(balError) ? SETUP_HINT : `Unable to read stock sources: ${balError.message}` }, { status: 500 })
  }

  const candidates = (balances ?? []).filter(
    s =>
      s.id === currentId ||
      (s.heat_source_id &&
        s.testing_entry_id &&
        String(s.heat_no ?? '').trim() !== '' &&
        norm(s.uom) === norm(uom) &&
        round3(Number(s.available_qty)) >= issuedQty),
  )

  const approvedEntries = new Set<string>()
  const approvedHeats = new Set<string>()
  const others = candidates.filter(s => s.id !== currentId)
  for (let i = 0; i < others.length; i += CHUNK) {
    const slice = others.slice(i, i + CHUNK)
    const [decRes, heatRes] = await Promise.all([
      service.from('rmt_heat_decisions').select('entry_id, decision').in('entry_id', slice.map(s => s.testing_entry_id as string)),
      service.from('grn_line_heat_sources').select('id, qc_status, stock_received_qty').in('id', slice.map(s => s.heat_source_id as string)),
    ])
    const failed = decRes.error || heatRes.error
    if (failed) {
      return NextResponse.json({ error: isMissingObject(failed) ? SETUP_HINT : `Unable to verify Quality approval: ${failed.message}` }, { status: 500 })
    }
    for (const d of decRes.data ?? []) if (d.decision === 'Approved') approvedEntries.add(d.entry_id)
    for (const h of heatRes.data ?? []) if (h.qc_status === 'Approved' && Number(h.stock_received_qty) > 0) approvedHeats.add(h.id)
  }

  const sources = candidates
    .filter(s => s.id === currentId || (approvedEntries.has(s.testing_entry_id) && approvedHeats.has(s.heat_source_id)))
    .sort((a, b) => String(a.receipt_date ?? '').localeCompare(String(b.receipt_date ?? '')) || String(a.grn_number ?? '').localeCompare(String(b.grn_number ?? '')))
    .map(s => ({
      stock_source_id: s.id as string,
      grn_number: (s.grn_number as string | null) ?? null,
      receipt_date: (s.receipt_date as string | null) ?? null,
      supplier_name: (s.supplier_name as string | null) ?? null,
      heat_no: String(s.heat_no ?? ''),
      current_qty: round3(Number(s.current_qty)),
      reserved_qty: round3(Number(s.reserved_qty)),
      available_qty: round3(Number(s.available_qty)),
      uom: (s.uom as string | null) ?? null,
      is_current: s.id === currentId,
    }))

  return NextResponse.json({ planned_qty: issuedQty, uom, sources })
}
