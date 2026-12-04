import { NextResponse } from 'next/server'
import { requireStoresAccess } from '@/lib/stores/access'
import { MATERIAL_SETUP_HINT } from '@/lib/work-order-materials'
import { getServiceClient, getSessionUser, isMissingObject } from '@/lib/qc/raw-material-testing-server'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * GET /api/stores/issue-requests/[woId]
 * Read-only. The planned raw-material lines saved on the CURRENT version of one released Work Order.
 * Planned Qty is read as saved (in the material's own UOM); it is never converted or taken from the Work Order Qty.
 * Nothing is issued, reserved or moved here.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ woId: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const denied = await requireStoresAccess(service, user.id)
  if (denied) return denied

  const { woId } = await params
  if (!UUID.test(woId)) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  const { data: wo, error } = await service
    .from('work_orders')
    .select('id, wo_number, status, raw_materials, amendment_no')
    .eq('id', woId)
    .maybeSingle()
  if (error) {
    if (isMissingObject(error)) return NextResponse.json({ error: MATERIAL_SETUP_HINT, setup_required: true }, { status: 500 })
    return NextResponse.json({ error: `Unable to read the Work Order materials: ${error.message}` }, { status: 500 })
  }
  if (!wo || String(wo.status ?? '').trim().toLowerCase() === 'draft') {
    return NextResponse.json({ error: 'This Work Order is not available as a Stores request.' }, { status: 404 })
  }

  const saved = Array.isArray(wo.raw_materials) ? (wo.raw_materials as Record<string, any>[]) : []
  const lines = saved.map(m => ({
    inventory_item_id: (m.inventory_item_id as string | null) ?? null,
    item_code: (m.item_code as string | null) ?? null,
    item_name: (m.item_name as string | null) ?? null,
    planned_qty: m.planned_qty === null || m.planned_qty === undefined ? null : Number(m.planned_qty),
    uom: (m.uom as string | null) ?? null,
  }))

  // The saved full issue, when Stores has already issued this Work Order. If it cannot be read the
  // screen is told so (never "not issued"), and issuing stays unavailable until it can be verified.
  let issue: Record<string, any> | null = null
  let issueUnavailable: string | null = null
  const BASE_ISSUE_COLUMNS = 'id, amendment_no, issue_date, issued_by_name, recorded_at'
  // Script 169 adds correction_version. Without it the saved issue still reads exactly as before and Correct Issue is simply unavailable.
  let correctionReady = true
  let { data: issueRow, error: issueError } = (await service
    .from('stores_wo_issues')
    .select(`${BASE_ISSUE_COLUMNS}, correction_version`)
    .eq('work_order_id', woId)
    .maybeSingle()) as { data: Record<string, any> | null; error: { message: string; code?: string } | null }
  if (issueError && /correction_version/i.test(issueError.message)) {
    correctionReady = false
    ;({ data: issueRow, error: issueError } = (await service
      .from('stores_wo_issues')
      .select(BASE_ISSUE_COLUMNS)
      .eq('work_order_id', woId)
      .maybeSingle()) as { data: Record<string, any> | null; error: { message: string; code?: string } | null })
  }
  if (issueError) {
    issueUnavailable = isMissingObject(issueError as any)
      ? 'Issue to Production needs database script 168 to be run first. Nothing can be issued until then.'
      : `The saved issue could not be read: ${issueError.message}`
  } else if (issueRow) {
    const { data: issueLines, error: linesError } = await service
      .from('stores_wo_issue_lines')
      .select('id, line_no, inventory_item_id, item_code, item_name, planned_qty, issued_qty, uom, grn_number, heat_no, stock_source_id, material_issue_id')
      .eq('issue_id', issueRow.id)
      .order('line_no', { ascending: true })
    if (linesError) {
      issueUnavailable = `The saved issue lines could not be read: ${linesError.message}`
    } else {
      // Lines issued for an additional material request (script 189) are shown in their own section; the original
      // issue and its Correct Issue keep seeing only the original lines. Without script 189 nothing is excluded.
      const { data: addlRows, error: addlError } = await service
        .from('stores_wo_issue_lines')
        .select('id')
        .eq('issue_id', issueRow.id)
        .not('additional_request_id', 'is', null)
      const addlLineIds = new Set<string>(addlError ? [] : (addlRows ?? []).map(r => r.id as string))
      const lineRows = (issueLines ?? []).filter(l => !addlLineIds.has(l.id as string))
      let canCorrect = false
      let correctionBlockedReason: string | null = null
      let history: Record<string, any>[] | null = null
      let historyUnavailable: string | null = null

      if (!correctionReady) {
        correctionBlockedReason = 'Correct Issue needs database script 169 to be run first.'
        historyUnavailable = correctionBlockedReason
      } else {
        // Dependency boundary: any Production return recorded against a reservation of this issue closes correction.
        // If this lookup cannot be completed, correction stays blocked; it is never assumed that no dependency exists.
        const reservationIds = lineRows.map(l => l.material_issue_id as string)
        const { data: deps, error: depError } = await service
          .from('inventory_material_returns')
          .select('id')
          .in('issue_id', reservationIds)
          .limit(1)
        if (depError) {
          correctionBlockedReason = 'Correction is blocked because the Production return / dispatch dependency check could not be completed. Details stay view-only.'
        } else if ((deps ?? []).length > 0) {
          correctionBlockedReason = 'A Production return has been recorded against this issue, so the saved details and History are view-only.'
        } else if (addlLineIds.size > 0) {
          correctionBlockedReason = 'Additional material has been issued against this Work Order, so the original issue details and History are view-only.'
        } else {
          canCorrect = true
        }

        const { data: corrections, error: corrError } = await service
          .from('stores_wo_issue_corrections')
          .select('id, correction_no, reason, old_issue_date, new_issue_date, corrected_by_name, corrected_at')
          .eq('issue_id', issueRow.id)
          .order('correction_no', { ascending: true })
        const corrIds = (corrections ?? []).map(c => c.id as string)
        const { data: corrLines, error: corrLinesError } =
          corrError || corrIds.length === 0
            ? { data: [] as Record<string, any>[], error: null }
            : await service
                .from('stores_wo_issue_correction_lines')
                .select('correction_id, line_no, item_code, item_name, old_grn_number, new_grn_number, old_heat_no, new_heat_no, old_stock_source_id, new_stock_source_id')
                .in('correction_id', corrIds)
                .order('line_no', { ascending: true })
        if (corrError || corrLinesError) {
          historyUnavailable = `The correction History could not be read: ${(corrError ?? corrLinesError)!.message}`
          canCorrect = false
          correctionBlockedReason = correctionBlockedReason ?? 'Correction is blocked because the History could not be read.'
        } else {
          const list = corrections ?? []
          const linesOf = (id: string) => (corrLines ?? []).filter(l => l.correction_id === id)
          const first = list[0]
          const firstLines = first ? linesOf(first.id as string) : []
          history = [
            {
              kind: 'original',
              correction_no: 0,
              issue_date: first ? first.old_issue_date : issueRow.issue_date,
              reason: null,
              by: issueRow.issued_by_name,
              at: issueRow.recorded_at,
              lines: lineRows.map(l => {
                const f = firstLines.find(x => x.line_no === l.line_no)
                return {
                  line_no: l.line_no,
                  item_code: l.item_code,
                  item_name: l.item_name,
                  old_grn_number: null,
                  old_heat_no: null,
                  new_grn_number: f ? f.old_grn_number : l.grn_number,
                  new_heat_no: f ? f.old_heat_no : l.heat_no,
                  source_changed: false,
                }
              }),
            },
            ...list.map(c => ({
              kind: 'correction',
              correction_no: c.correction_no,
              issue_date: c.new_issue_date,
              old_issue_date: c.old_issue_date,
              reason: c.reason,
              by: c.corrected_by_name,
              at: c.corrected_at,
              lines: linesOf(c.id as string).map(l => ({
                line_no: l.line_no,
                item_code: l.item_code,
                item_name: l.item_name,
                old_grn_number: l.old_grn_number,
                old_heat_no: l.old_heat_no,
                new_grn_number: l.new_grn_number,
                new_heat_no: l.new_heat_no,
                source_changed: l.old_stock_source_id !== l.new_stock_source_id,
              })),
            })),
          ]
        }
      }

      issue = {
        ...issueRow,
        correction_version: correctionReady ? Number(issueRow.correction_version ?? 0) : null,
        can_correct: canCorrect,
        correction_blocked_reason: canCorrect ? null : correctionBlockedReason,
        history,
        history_unavailable: historyUnavailable,
        lines: lineRows.map(l => ({ ...l, planned_qty: Number(l.planned_qty), issued_qty: Number(l.issued_qty) })),
      }
    }
  }

  return NextResponse.json({
    wo_id: wo.id,
    wo_number: wo.wo_number,
    status: wo.status,
    amendment_no: Number(wo.amendment_no ?? 0),
    lines,
    issue,
    issue_unavailable: issueUnavailable,
  })
}
