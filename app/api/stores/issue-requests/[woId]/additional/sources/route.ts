import { NextResponse } from 'next/server'
import { requireStoresAccess } from '@/lib/stores/access'
import { getServiceClient, getSessionUser, isMissingObject } from '@/lib/qc/raw-material-testing-server'
import { ADDL_SETUP_HINT, ADDL_UUID, isAddlSetupMissing } from '@/lib/wo-additional-material'

const CHUNK = 150
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase()
const round3 = (n: number) => Math.round(n * 1000) / 1000
const SETUP_HINT = 'Select Source needs database scripts 158, 159, 163 and 165 to be run first.'

/**
 * GET /api/stores/issue-requests/[woId]/additional/sources?request_id=...&inventory_item_id=...
 * Read-only. Receipt sources that may be chosen for ONE line of a PENDING additional material request. The quantity and UOM
 * come from the saved request. A source is listed only when it is the SAME Heat the Work Order's original issue used for
 * this material, is approved and received into stock, is in the same UOM and alone has enough free quantity for the FULL
 * additional quantity. Nothing is reserved, issued or changed here.
 */
export async function GET(req: Request, { params }: { params: Promise<{ woId: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const service = getServiceClient()
  const denied = await requireStoresAccess(service, user.id)
  if (denied) return denied

  const { woId } = await params
  const url = new URL(req.url)
  const requestId = url.searchParams.get('request_id') ?? ''
  const itemId = url.searchParams.get('inventory_item_id') ?? ''
  if (!ADDL_UUID.test(woId) || !ADDL_UUID.test(requestId) || !ADDL_UUID.test(itemId)) {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  }

  const { data: request, error: reqError } = await service
    .from('wo_additional_material_requests')
    .select('id, status, work_order_id')
    .eq('id', requestId)
    .maybeSingle()
  if (reqError) {
    if (isAddlSetupMissing(reqError)) return NextResponse.json({ error: ADDL_SETUP_HINT, setup_required: true }, { status: 500 })
    return NextResponse.json({ error: `The request could not be read: ${reqError.message}` }, { status: 500 })
  }
  if (!request || request.work_order_id !== woId) return NextResponse.json({ error: 'The request was not found on this Work Order.' }, { status: 404 })
  if (request.status !== 'Pending') {
    return NextResponse.json({ error: `This request is ${request.status}. Reload to see the current state.` }, { status: 409 })
  }

  const { data: line, error: lineError } = await service
    .from('wo_additional_material_request_lines')
    .select('qty, uom')
    .eq('request_id', requestId)
    .eq('inventory_item_id', itemId)
    .maybeSingle()
  if (lineError) return NextResponse.json({ error: `The request line could not be read: ${lineError.message}` }, { status: 500 })
  if (!line) return NextResponse.json({ error: 'This material is not on the request.' }, { status: 400 })
  const qty = Number(line.qty)
  const uom = String(line.uom ?? '').trim()

  const { data: issue, error: issueError } = await service.from('stores_wo_issues').select('id').eq('work_order_id', woId).maybeSingle()
  if (issueError) return NextResponse.json({ error: `The original issue could not be read: ${issueError.message}` }, { status: 500 })
  if (!issue) return NextResponse.json({ error: 'The original material issue has not been confirmed yet.' }, { status: 409 })
  const { data: origLines, error: origError } = await service
    .from('stores_wo_issue_lines')
    .select('heat_no')
    .eq('issue_id', issue.id)
    .eq('inventory_item_id', itemId)
  if (origError) return NextResponse.json({ error: `The original issue lines could not be read: ${origError.message}` }, { status: 500 })
  const heats = Array.from(new Set((origLines ?? []).map(l => norm(l.heat_no)).filter(Boolean)))
  if (heats.length === 0) {
    return NextResponse.json({ error: 'This material has no original issue on the Work Order, so its Heat cannot be matched.' }, { status: 409 })
  }

  const { data: item, error: itemError } = await service
    .from('inventory_items')
    .select('current_stock, reserved_stock')
    .eq('id', itemId)
    .maybeSingle()
  if (itemError) return NextResponse.json({ error: `Unable to read the Item's stock: ${itemError.message}` }, { status: 500 })
  if (!item) return NextResponse.json({ error: 'The Item was not found in Inventory.' }, { status: 404 })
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
      heats.includes(norm(s.heat_no)) &&
      norm(s.uom) === norm(uom) &&
      round3(Number(s.available_qty)) >= round3(qty),
  )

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
      return NextResponse.json({ error: isMissingObject(failed) ? SETUP_HINT : `Unable to verify Quality approval: ${failed.message}` }, { status: 500 })
    }
    for (const d of decRes.data ?? []) if (d.decision === 'Approved') approvedEntries.add(d.entry_id)
    for (const h of heatRes.data ?? []) if (h.qc_status === 'Approved' && Number(h.stock_received_qty) > 0) approvedHeats.add(h.id)
  }

  const sources =
    itemFree >= round3(qty)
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

  return NextResponse.json({ planned_qty: round3(qty), uom, original_heats: heats, sources })
}
