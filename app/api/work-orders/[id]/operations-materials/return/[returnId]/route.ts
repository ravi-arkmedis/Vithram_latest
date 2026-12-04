import { NextResponse } from 'next/server'
import { requireWorkOrderOperationsAccess } from '@/lib/work-orders/operations-access'
import { getServiceClient, getSessionUser, isMissingObject } from '@/lib/qc/raw-material-testing-server'
import { loadProductionReturnEvents, loadProductionReturns } from '@/lib/stores/production-returns'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type HistoryEntry = {
  key: string
  event_type: string
  previous_status: string | null
  new_status: string | null
  reason: string | null
  quantity: number | null
  return_date: string | null
  previous_quantity?: number | null
  previous_return_date?: string | null
  acted_by_name: string | null
  acted_at: string | null
  derived: boolean
}

const round3 = (n: number) => Math.round(n * 1000) / 1000
const istDate = (iso: string) => new Date(new Date(iso).getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10)

/**
 * GET /api/work-orders/[id]/operations-materials/return/[returnId]
 * Strictly read-only: opening View / History creates no return, event, reservation or stock movement.
 * Reads the SAME saved return Stores reads (loadProductionReturns), after confirming through the saved
 * return -> original issue -> issued line -> Work Order links that it belongs to the Work Order in the URL.
 * Nothing is matched by name or text. A failed read answers with an error, never an empty or invented record.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; returnId: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const denied = await requireWorkOrderOperationsAccess(service, user.id)
  if (denied) return denied

  const { id, returnId } = await params
  if (!UUID.test(id) || !UUID.test(returnId)) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  const notFound = () => NextResponse.json({ error: 'This return was not found on this work order.' }, { status: 404 })

  const { data: saved, error: savedError } = await service.from('inventory_material_returns').select('*').eq('id', returnId).maybeSingle()
  if (savedError) return NextResponse.json({ error: `The saved return could not be read: ${savedError.message}` }, { status: 500 })
  if (!saved) return notFound()

  // Saved return -> original issue (reservation) -> issued line -> Stores issue -> Work Order.
  const { data: lines, error: lineError } = await service
    .from('stores_wo_issue_lines')
    .select('id, issue_id')
    .eq('material_issue_id', saved.issue_id)
    .limit(2)
  if (lineError) {
    return NextResponse.json(
      {
        error: isMissingObject(lineError)
          ? 'Stores issues are not set up yet (database script 168 has not been run).'
          : `The saved issue line could not be read: ${lineError.message}`,
      },
      { status: 500 },
    )
  }
  if (!lines || lines.length === 0) return notFound()
  if (lines.length > 1) {
    return NextResponse.json({ error: 'More than one issued line is linked to the original issue of this return, so it cannot be shown reliably.' }, { status: 500 })
  }
  const line = lines[0]

  const { data: header, error: headerError } = await service
    .from('stores_wo_issues')
    .select('id, work_order_id, issue_date, issued_by_name')
    .eq('id', line.issue_id)
    .maybeSingle()
  if (headerError) return NextResponse.json({ error: `The saved Stores issue could not be read: ${headerError.message}` }, { status: 500 })
  if (!header || header.work_order_id !== id) return notFound()
  if (saved.work_order_id && saved.work_order_id !== id) return notFound()

  let row
  try {
    row = (await loadProductionReturns(service, returnId))[0]
  } catch (e) {
    return NextResponse.json({ error: `The saved return could not be read: ${e instanceof Error ? e.message : 'unknown error'}` }, { status: 500 })
  }
  if (!row) return notFound()

  const { events, unavailable } = await loadProductionReturnEvents(service, returnId)

  let history: HistoryEntry[] | null = null
  if (events) {
    history = events.map(e => ({
      key: e.id,
      event_type: e.event_type,
      previous_status: e.previous_status === 'Submitted' ? 'Awaiting Stores' : e.previous_status,
      new_status: e.new_status === 'Submitted' ? 'Awaiting Stores' : e.new_status,
      reason: e.reason,
      quantity: e.return_qty,
      // The submission and resubmission events carry the entered Return Date; a send-back event stores the submission time there.
      return_date:
        e.event_type === 'Resubmitted' || e.event_type === 'Cancelled'
          ? (e.new_return_date ? String(e.new_return_date).slice(0, 10) : null)
          : e.event_type === 'Submitted'
            ? String(e.return_date).slice(0, 10)
            : null,
      previous_quantity: e.event_type === 'Resubmitted' ? e.previous_return_qty : null,
      previous_return_date: e.event_type === 'Resubmitted' && e.previous_return_date ? String(e.previous_return_date).slice(0, 10) : null,
      acted_by_name: e.acted_by_name,
      acted_at: e.acted_at,
      derived: false,
    }))
    // Returns saved before script 172 have no Submitted event: show the submission from the saved return itself.
    if (!history.some(h => h.event_type === 'Submitted')) {
      history.push({
        key: `submitted-${row.id}`,
        event_type: 'Submitted',
        previous_status: null,
        new_status: 'Awaiting Stores',
        reason: null,
        quantity: row.quantity,
        return_date: saved.return_date ?? null,
        acted_by_name: row.submitted_by_name,
        acted_at: row.submitted_at,
        derived: true,
      })
    }
    // Acceptance is saved on the return itself (user and time); it has no History row of its own.
    if (row.status === 'Accepted' && row.accepted_at) {
      history.push({
        key: `accepted-${row.id}`,
        event_type: 'Accepted',
        previous_status: 'Awaiting Stores',
        new_status: 'Accepted',
        reason: null,
        quantity: row.quantity,
        return_date: null,
        acted_by_name: row.accepted_by_name,
        acted_at: row.accepted_at,
        derived: true,
      })
    }
    history.sort((a, b) => String(a.acted_at ?? '').localeCompare(String(b.acted_at ?? '')))
  }

  // Correction inputs, read fresh on every open. Only computed while the return is Sent Back for Correction.
  // Returnable limit for a correction: the original issue minus every OTHER saved return of it (this return's old quantity excluded).
  let maxCorrectableQty: number | null = null
  let correctionError: string | null = null
  if (row.status === 'Sent Back for Correction') {
    if (row.original_issue_qty === null || !row.source_available) {
      correctionError = 'The original issue or source of this return could not be read, so it cannot be corrected right now.'
    } else {
      const { data: others, error: othersError } = await service
        .from('inventory_material_returns')
        .select('quantity')
        .eq('issue_id', saved.issue_id)
        .neq('id', returnId)
      if (othersError) {
        correctionError = `The other returns of this issue could not be read: ${othersError.message}`
      } else {
        const otherQty = (others ?? []).reduce((sum, o) => sum + Number(o.quantity), 0)
        maxCorrectableQty = Math.max(0, round3(row.original_issue_qty - otherQty))
      }
    }
  }

  return NextResponse.json({
    today_ist: new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10),
    correction: {
      max_qty: maxCorrectableQty,
      error: correctionError,
      submission_version: row.submission_version,
      sent_back_at: row.sent_back_at,
      // The saved Return Date as a plain date (returns saved before script 172 fall back to their submission date, IST).
      saved_return_date: saved.return_date ? String(saved.return_date).slice(0, 10) : istDate(row.submitted_at),
    },
    return: {
      id: row.id,
      work_order_id: id,
      wo_number: row.wo_number,
      issue_line_id: line.id,
      item_code: row.item_code,
      item_name: row.item_name,
      original_issue_qty: row.original_issue_qty,
      uom: row.uom,
      issue_date: header.issue_date ?? null,
      grn_number: row.grn_number,
      heat_no: row.heat_no,
      quantity: row.quantity,
      return_date: row.return_date,
      return_date_entered: saved.return_date != null,
      status: row.status,
      raw_status: row.raw_status,
      submitted_by_name: row.submitted_by_name,
      submitted_at: row.submitted_at,
      accepted_by_name: row.accepted_by_name,
      accepted_at: row.accepted_at,
      send_back_reason: row.send_back_reason,
      sent_back_by_name: row.sent_back_by_name,
      sent_back_at: row.sent_back_at,
      cancellation_reason: row.cancellation_reason,
      cancelled_by_name: row.cancelled_by_name,
      cancelled_at: row.cancelled_at,
      source_error: row.source_available
        ? null
        : 'The original issue, Heat source or Item link of this return could not be fully read. Fields shown as "-" are unavailable.',
    },
    history,
    history_error: unavailable,
  })
}
