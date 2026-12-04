import type { SupabaseClient } from '@supabase/supabase-js'

export type ProductionReturnStatus = 'Awaiting Stores' | 'Sent Back for Correction' | 'Accepted' | 'Cancelled'

export type ProductionReturnRow = {
  id: string
  issue_id: string
  wo_number: string | null
  item_code: string | null
  item_name: string | null
  quantity: number
  uom: string | null
  return_date: string
  submitted_at: string
  submitted_by_name: string | null
  status: ProductionReturnStatus | null
  raw_status: string
  accepted_by_name: string | null
  accepted_at: string | null
  issue_confirmed_at: string | null
  issue_confirmed_by_name: string | null
  original_issue_qty: number | null
  grn_number: string | null
  heat_no: string | null
  source_available: boolean
  submission_version: number | null
  send_back_reason: string | null
  sent_back_by_name: string | null
  sent_back_at: string | null
  // Null until script 174 has been run, and for every return that was never cancelled.
  cancellation_reason: string | null
  cancelled_by_name: string | null
  cancelled_at: string | null
}

export type ProductionReturnEvent = {
  id: string
  return_id: string
  event_no: number
  event_type: string
  previous_status: string
  new_status: string
  reason: string
  return_qty: number
  return_date: string
  acted_by_name: string | null
  acted_at: string
  // Only saved on resubmission events (script 173); null on every other event.
  previous_return_qty: number | null
  previous_return_date: string | null
  new_return_date: string | null
}

// The saved return only knows Submitted / Accepted today. Any other saved value that Production may add later is
// mapped explicitly; an unrecognised value is surfaced as unknown (status null) rather than guessed.
export function mapStatus(raw: string): ProductionReturnStatus | null {
  switch (raw.trim().toLowerCase()) {
    case 'submitted':
    case 'awaiting stores':
      return 'Awaiting Stores'
    case 'sent back':
    case 'sent back for correction':
      return 'Sent Back for Correction'
    case 'accepted':
      return 'Accepted'
    case 'cancelled':
    case 'canceled':
      return 'Cancelled'
    default:
      return null
  }
}

/** Read-only. Throws on any failed read so a failed load is never shown as an empty list. */
export async function loadProductionReturns(service: SupabaseClient, returnId?: string): Promise<ProductionReturnRow[]> {
  let q = service.from('inventory_material_returns').select('*').order('submitted_at', { ascending: false }).limit(500)
  if (returnId) q = q.eq('id', returnId)
  const { data: returns, error } = await q
  if (error) throw new Error(error.message)
  const rows = returns ?? []
  if (rows.length === 0) return []

  const issueIds = Array.from(new Set(rows.map(r => r.issue_id as string)))
  const sourceIds = Array.from(new Set(rows.map(r => r.stock_source_id as string)))
  const itemIds = Array.from(new Set(rows.map(r => r.inventory_item_id as string)))

  const [issuesRes, sourcesRes, itemsRes] = await Promise.all([
    service.from('inventory_material_issues').select('*').in('id', issueIds),
    service.from('inventory_stock_sources').select('id, grn_number, heat_no, uom').in('id', sourceIds),
    service.from('inventory_items').select('id, item_code, item_name, uom').in('id', itemIds),
  ])
  const firstError = issuesRes.error || sourcesRes.error || itemsRes.error
  if (firstError) throw new Error(firstError.message)

  const issueById = new Map((issuesRes.data ?? []).map(i => [i.id as string, i]))
  const sourceById = new Map((sourcesRes.data ?? []).map(s => [s.id as string, s]))
  const itemById = new Map((itemsRes.data ?? []).map(i => [i.id as string, i]))

  return rows.map(r => {
    const issue = issueById.get(r.issue_id)
    const source = sourceById.get(r.stock_source_id)
    const item = itemById.get(r.inventory_item_id)
    const sourceAvailable = !!issue && !!source && !!item
    return {
      id: r.id,
      issue_id: r.issue_id,
      wo_number: issue?.wo_number ?? null,
      item_code: item?.item_code ?? null,
      item_name: item?.item_name ?? null,
      quantity: Number(r.quantity),
      uom: issue?.uom ?? source?.uom ?? item?.uom ?? null,
      // Production's entered handover date; returns saved before script 172 have none and keep showing the submission date.
      return_date: r.return_date ?? r.submitted_at,
      submitted_at: r.submitted_at,
      submitted_by_name: r.submitted_by_name ?? null,
      status: mapStatus(String(r.status ?? '')),
      raw_status: String(r.status ?? ''),
      accepted_by_name: r.accepted_by_name ?? null,
      accepted_at: r.accepted_at ?? null,
      issue_confirmed_at: issue?.confirmed_at ?? null,
      issue_confirmed_by_name: issue?.confirmed_by_name ?? null,
      original_issue_qty: issue ? Number(issue.quantity) : null,
      grn_number: source?.grn_number ?? null,
      heat_no: source?.heat_no ?? issue?.heat_no ?? null,
      source_available: sourceAvailable,
      // Null until script 171 has been run; the screen then keeps Send Back for Correction unavailable.
      submission_version: r.submission_version === undefined || r.submission_version === null ? null : Number(r.submission_version),
      send_back_reason: r.send_back_reason ?? null,
      sent_back_by_name: r.sent_back_by_name ?? null,
      sent_back_at: r.sent_back_at ?? null,
      cancellation_reason: r.cancellation_reason ?? null,
      cancelled_by_name: r.cancelled_by_name ?? null,
      cancelled_at: r.cancelled_at ?? null,
    }
  })
}

/** Read-only send-back History of one return, oldest first. A failed read is reported, never shown as "no history". */
export async function loadProductionReturnEvents(
  service: SupabaseClient,
  returnId: string,
): Promise<{ events: ProductionReturnEvent[] | null; unavailable: string | null }> {
  const { data, error } = await service
    .from('stores_production_return_events')
    // '*' so the optional columns added by script 173 are read when present, without breaking History before that script is run.
    .select('*')
    .eq('return_id', returnId)
    .order('event_no', { ascending: true })
  if (error) {
    const missing = /stores_production_return_events|does not exist|schema cache/i.test(error.message)
    return {
      events: null,
      unavailable: missing
        ? 'History needs database script 171 to be run first (scripts/171_stores_send_back_production_return.sql).'
        : `The History could not be read: ${error.message}`,
    }
  }
  return {
    events: (data ?? []).map(e => ({
      ...e,
      return_qty: Number(e.return_qty),
      previous_return_qty: e.previous_return_qty === null || e.previous_return_qty === undefined ? null : Number(e.previous_return_qty),
      previous_return_date: e.previous_return_date ?? null,
      new_return_date: e.new_return_date ?? null,
    })) as ProductionReturnEvent[],
    unavailable: null,
  }
}
