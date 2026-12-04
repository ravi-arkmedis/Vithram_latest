import { NextResponse } from 'next/server'
import { requireStoresAccess } from '@/lib/stores/access'
import { getServiceClient, getSessionUser, isMissingObject } from '@/lib/qc/raw-material-testing-server'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CHUNK = 150
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase()
const round3 = (n: number) => Math.round(n * 1000) / 1000

const SETUP_HINT = 'Select Source needs database scripts 158, 159, 163 and 165 to be run first.'

/**
 * GET /api/stores/issue-requests/[woId]/sources?inventory_item_id=...
 * Read-only. Receipt sources that may be chosen for ONE planned material line of the Work Order's CURRENT plan.
 * The Planned Qty and UOM come from the saved plan, never from the caller. A source is listed only when it is a Heat
 * received into stock by Stores, its Quality approval is still in effect, it is in the Item's own UOM and it alone has
 * enough free quantity for the FULL Planned Qty. Nothing is reserved, issued or changed here.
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

  const { data: wo, error: woError } = await service
    .from('work_orders')
    .select('id, status, raw_materials')
    .eq('id', woId)
    .maybeSingle()
  if (woError) return NextResponse.json({ error: `Unable to read the Work Order: ${woError.message}` }, { status: 500 })
  if (!wo || norm(wo.status) === 'draft') {
    return NextResponse.json({ error: 'This Work Order is not available as a Stores request.' }, { status: 404 })
  }

  const plan = (Array.isArray(wo.raw_materials) ? (wo.raw_materials as Record<string, any>[]) : []).find(
    m => String(m.inventory_item_id ?? '') === itemId,
  )
  const plannedQty = plan?.planned_qty === null || plan?.planned_qty === undefined ? NaN : Number(plan.planned_qty)
  const uom = String(plan?.uom ?? '').trim()
  if (!plan || !(plannedQty > 0) || !uom) {
    return NextResponse.json({ error: 'This material is not planned on the Work Order with a quantity and UOM.' }, { status: 400 })
  }

  const { data: item, error: itemError } = await service
    .from('inventory_items')
    .select('current_stock, reserved_stock')
    .eq('id', itemId)
    .maybeSingle()
  if (itemError) return NextResponse.json({ error: `Unable to read the Item's stock: ${itemError.message}` }, { status: 500 })
  if (!item) return NextResponse.json({ error: 'The planned Item was not found in Inventory.' }, { status: 404 })
  const itemFree = round3(Number(item.current_stock ?? 0) - Number(item.reserved_stock ?? 0))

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
      s.heat_source_id &&
      s.testing_entry_id &&
      String(s.heat_no ?? '').trim() !== '' &&
      norm(s.uom) === norm(uom) &&
      round3(Number(s.available_qty)) >= round3(plannedQty),
  )

  // Quality approval and the received Heat must still be in effect right now.
  const approvedEntries = new Set<string>()
  const approvedHeats = new Set<string>()
  const entryIds = candidates.map(s => s.testing_entry_id as string)
  const heatIds = candidates.map(s => s.heat_source_id as string)
  for (let i = 0; i < candidates.length; i += CHUNK) {
    const [decRes, heatRes] = await Promise.all([
      service.from('rmt_heat_decisions').select('entry_id, decision').in('entry_id', entryIds.slice(i, i + CHUNK)),
      service.from('grn_line_heat_sources').select('id, qc_status, stock_received_qty').in('id', heatIds.slice(i, i + CHUNK)),
    ])
    const failed = decRes.error || heatRes.error
    if (failed) {
      return NextResponse.json(
        { error: isMissingObject(failed) ? SETUP_HINT : `Unable to verify Quality approval: ${failed.message}` },
        { status: 500 },
      )
    }
    for (const d of decRes.data ?? []) if (d.decision === 'Approved') approvedEntries.add(d.entry_id)
    for (const h of heatRes.data ?? []) if (h.qc_status === 'Approved' && Number(h.stock_received_qty) > 0) approvedHeats.add(h.id)
  }

  const sources = itemFree >= round3(plannedQty)
    ? candidates
        .filter(s => approvedEntries.has(s.testing_entry_id) && approvedHeats.has(s.heat_source_id))
        .sort((a, b) => String(a.receipt_date ?? '').localeCompare(String(b.receipt_date ?? '')) || String(a.grn_number ?? '').localeCompare(String(b.grn_number ?? '')))
        .map(s => ({
          stock_source_id: s.id as string,
          grn_number: (s.grn_number as string | null) ?? null,
          receipt_date: (s.receipt_date as string | null) ?? null,
          supplier_name: (s.supplier_name as string | null) ?? null,
          heat_no: s.heat_no as string,
          current_qty: round3(Number(s.current_qty)),
          reserved_qty: round3(Number(s.reserved_qty)),
          available_qty: round3(Number(s.available_qty)),
          uom: (s.uom as string | null) ?? null,
        }))
    : []

  return NextResponse.json({ planned_qty: round3(plannedQty), uom, sources })
}
