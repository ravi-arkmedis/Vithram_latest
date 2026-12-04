import { NextResponse } from 'next/server'
import { requireWorkOrderOperationsAccess } from '@/lib/work-orders/operations-access'
import { getServiceClient, getSessionUser, isMissingObject } from '@/lib/qc/raw-material-testing-server'
import { mapStatus } from '@/lib/stores/production-returns'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const round3 = (n: number) => Math.round(n * 1000) / 1000

/**
 * GET /api/work-orders/[id]/operations-materials
 * Strictly read-only. Feeds Work Order Operations -> Materials.
 *  - plan:  the raw-material lines saved on this Work Order (Planned Qty in the material's own UOM, as saved).
 *  - issue: the actual saved Stores issue lines of this Work Order (effective values after any permitted correction).
 * The plan and the issue are read and reported separately, so a failed read is never shown as an empty list,
 * and "plan exists but nothing issued yet" is distinct from both.
 * Nothing is created, reserved, issued, returned or moved here.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const denied = await requireWorkOrderOperationsAccess(service, user.id)
  if (denied) return denied

  const { id } = await params
  if (!UUID.test(id)) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  // ── Saved material plan ───────────────────────────────────────────────────
  type WoRow = { id: string; wo_number: string | null; raw_materials: unknown }
  let wo = null as WoRow | null
  let planError: string | null = null
  {
    const { data, error } = await service.from('work_orders').select('id, wo_number, raw_materials').eq('id', id).maybeSingle()
    if (error) {
      planError = isMissingObject(error)
        ? 'The Work Order material plan is not set up yet (database script 160 has not been run).'
        : /raw_materials/i.test(error.message)
          ? 'The Work Order material plan is not set up yet (database script 160 has not been run).'
          : `The saved material plan could not be read: ${error.message}`
    } else if (!data) {
      return NextResponse.json({ error: 'Work Order not found.' }, { status: 404 })
    } else {
      wo = data as WoRow
    }
  }

  const plan = wo
    ? (Array.isArray(wo.raw_materials) ? (wo.raw_materials as Record<string, any>[]) : []).map(m => ({
        inventory_item_id: (m.inventory_item_id as string | null) ?? null,
        item_code: (m.item_code as string | null) ?? null,
        item_name: (m.item_name as string | null) ?? null,
        planned_qty: m.planned_qty === null || m.planned_qty === undefined ? null : Number(m.planned_qty),
        uom: (m.uom as string | null) ?? null,
      }))
    : null

  // ── Actual saved Stores issue ─────────────────────────────────────────────
  let issue: Record<string, any> | null = null
  let issueError: string | null = null

  const { data: issueRow, error: issueRowError } = await service
    .from('stores_wo_issues')
    .select('id, work_order_id, issue_date, issued_by_name, recorded_at')
    .eq('work_order_id', id)
    .maybeSingle()

  if (issueRowError) {
    issueError = isMissingObject(issueRowError)
      ? 'Stores issues are not set up yet (database script 168 has not been run), so issued material cannot be shown.'
      : `The saved Stores issue could not be read: ${issueRowError.message}`
  } else if (issueRow) {
    const { data: lines, error: linesError } = await service
      .from('stores_wo_issue_lines')
      .select('id, line_no, inventory_item_id, item_code, item_name, issued_qty, uom, grn_number, heat_no, stock_source_id, material_issue_id')
      .eq('issue_id', issueRow.id)
      .order('line_no', { ascending: true })

    if (linesError) {
      issueError = `The saved issue lines could not be read: ${linesError.message}`
    } else {
      const lineRows = lines ?? []

      // Returnable quantity per ORIGINAL issue line (its reservation row), using the same quantity protection as the
      // Stores handover list: issued - accepted returns - returns still pending or sent back. If this cannot be read, the
      // return action is blocked for every line - it is never assumed that nothing has been returned.
      const reservationIds = lineRows.map(l => l.material_issue_id as string | null).filter((v): v is string => !!v)
      let returnsByIssue = new Map<string, { accepted: number; pending: number }>()
      let returnsError: string | null = null
      // The saved returns themselves (the same rows Stores reads), grouped by the original issue they belong to.
      const returnRowsByIssue = new Map<string, Record<string, unknown>[]>()
      if (reservationIds.length > 0) {
        const { data: returns, error: returnsReadError } = await service
          .from('inventory_material_returns')
          .select('*')
          .in('issue_id', reservationIds)
        if (returnsReadError) {
          returnsError = `Saved returns could not be read: ${returnsReadError.message}`
        } else {
          for (const r of returns ?? []) {
            const key = r.issue_id as string
            const entry = returnsByIssue.get(key) ?? { accepted: 0, pending: 0 }
            if (r.status === 'Accepted') entry.accepted += Number(r.quantity)
            else if (r.status === 'Submitted' || r.status === 'Sent Back for Correction') entry.pending += Number(r.quantity)
            returnsByIssue.set(key, entry)

            if (!r.work_order_id || r.work_order_id === id) {
              const shown = returnRowsByIssue.get(key) ?? []
              shown.push({
                id: r.id,
                quantity: Number(r.quantity),
                status: mapStatus(String(r.status ?? '')),
                raw_status: String(r.status ?? ''),
                // Production's entered handover date; returns saved before script 172 have none and show their submission date.
                return_date: r.return_date ?? r.submitted_at ?? null,
                return_date_entered: r.return_date != null,
                submitted_by_name: r.submitted_by_name ?? null,
                submitted_at: r.submitted_at ?? null,
                accepted_by_name: r.accepted_by_name ?? null,
                accepted_at: r.accepted_at ?? null,
                send_back_reason: r.send_back_reason ?? null,
                sent_back_by_name: r.sent_back_by_name ?? null,
                sent_back_at: r.sent_back_at ?? null,
              })
              returnRowsByIssue.set(key, shown)
            }
          }
          for (const list of returnRowsByIssue.values()) {
            list.sort((a, b) => String(a.submitted_at ?? '').localeCompare(String(b.submitted_at ?? '')))
          }
        }
      }

      issue = {
        id: issueRow.id,
        issue_date: issueRow.issue_date,
        issued_by_name: issueRow.issued_by_name,
        recorded_at: issueRow.recorded_at,
        // Null-safe: when the saved returns could not be read, the screen shows this error instead of an empty list.
        returns_error: returnsError,
        lines: lineRows.map(l => {
          const issued = Number(l.issued_qty)
          const resId = (l.material_issue_id as string | null) ?? null
          let returnable: number | null = null
          let blocked: string | null = null
          if (!resId || !l.stock_source_id) {
            blocked = 'The original issue or source link is not available for this line.'
          } else if (returnsError) {
            blocked = returnsError
          } else {
            const r = returnsByIssue.get(resId) ?? { accepted: 0, pending: 0 }
            returnable = round3(issued - r.accepted - r.pending)
          }
          return {
            issue_line_id: l.id,
            line_no: l.line_no,
            work_order_id: id,
            inventory_item_id: l.inventory_item_id,
            item_code: l.item_code,
            item_name: l.item_name,
            issued_qty: issued,
            uom: l.uom,
            grn_number: l.grn_number,
            heat_no: l.heat_no,
            stock_source_id: l.stock_source_id,
            material_issue_id: resId,
            returnable_qty: returnable,
            return_blocked_reason: blocked,
            returns: resId && !returnsError ? (returnRowsByIssue.get(resId) ?? []) : [],
          }
        }),
      }
    }
  }

  return NextResponse.json({
    wo_id: id,
    wo_number: wo?.wo_number ?? null,
    plan,
    plan_error: planError,
    issue,
    issue_error: issueError,
    today_ist: new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10),
  })
}
