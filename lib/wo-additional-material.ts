export const ADDL_SETUP_HINT =
  'Additional material requests need database script 189 to be run first. Nothing was saved.'

export const ADDL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** True when a database error means script 189 (tables / functions / columns) has not been run. */
export function isAddlSetupMissing(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false
  if (['42P01', '42883', '42703', 'PGRST202', 'PGRST205', 'PGRST204'].includes(String(error.code ?? ''))) return true
  return /wo_additional_material|wo_addl_|stores_confirm_wo_additional_issue|additional_request_id|could not find the function|schema cache/i.test(
    error.message ?? '',
  )
}

/** The IST calendar date, matching how every other date rule in the app is evaluated. */
export function todayIst(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
}

export interface AddlRequestLine {
  line_no: number
  inventory_item_id: string
  item_code: string | null
  item_name: string | null
  qty: number
  uom: string
}

export interface AddlHistoryEntry {
  id: string
  action: string
  reason: string | null
  old_values: unknown
  new_values: unknown
  acted_by_name: string | null
  acted_at: string | null
}

export interface AddlIssuedLine {
  item_code: string | null
  item_name: string | null
  issued_qty: number
  uom: string | null
  grn_number: string | null
  heat_no: string | null
  issue_date: string | null
}

export interface AddlRequest {
  id: string
  request_no: number
  purpose: string
  replacement_grn_number: string | null
  replacement_jo_number: string | null
  replacement_non_reusable_qty: number | null
  reason: string
  status: 'Pending' | 'Issued' | 'Cancelled'
  version: number
  requested_by_name: string | null
  requested_at: string | null
  issue_date: string | null
  issued_by_name: string | null
  issued_at: string | null
  lines: AddlRequestLine[]
  issued_lines: AddlIssuedLine[]
  history: AddlHistoryEntry[]
}

/** Strictly read-only: every additional material request of a Work Order with its lines, issued lines and history. */
export async function loadAdditionalRequests(
  service: any,
  workOrderId: string,
): Promise<{ setup_required: boolean; error: string | null; requests: AddlRequest[] }> {
  const { data: reqs, error } = await service
    .from('wo_additional_material_requests')
    .select(
      'id, request_no, purpose, replacement_grn_number, replacement_jo_number, replacement_non_reusable_qty, reason, status, version, requested_by_name, requested_at, issue_date, issued_by_name, issued_at',
    )
    .eq('work_order_id', workOrderId)
    .order('request_no', { ascending: false })
  if (error) {
    if (isAddlSetupMissing(error)) return { setup_required: true, error: null, requests: [] }
    return { setup_required: false, error: `The additional material requests could not be read: ${error.message}`, requests: [] }
  }
  const rows = (reqs ?? []) as Record<string, any>[]
  if (rows.length === 0) return { setup_required: false, error: null, requests: [] }

  const ids = rows.map(r => r.id as string)
  const [linesRes, histRes, issuedRes] = await Promise.all([
    service
      .from('wo_additional_material_request_lines')
      .select('request_id, line_no, inventory_item_id, item_code, item_name, qty, uom')
      .in('request_id', ids)
      .order('line_no', { ascending: true }),
    service
      .from('wo_additional_material_request_history')
      .select('id, request_id, action, reason, old_values, new_values, acted_by_name, acted_at')
      .in('request_id', ids)
      .order('acted_at', { ascending: true }),
    service
      .from('stores_wo_issue_lines')
      .select('additional_request_id, item_code, item_name, issued_qty, uom, grn_number, heat_no, additional_issue_date')
      .in('additional_request_id', ids)
      .order('line_no', { ascending: true }),
  ])
  const failed = linesRes.error || histRes.error || issuedRes.error
  if (failed) {
    return { setup_required: false, error: `The additional material request details could not be read: ${failed.message}`, requests: [] }
  }

  const group = <T extends Record<string, any>>(list: T[] | null, key: string) => {
    const map = new Map<string, T[]>()
    for (const row of list ?? []) {
      const k = String(row[key])
      map.set(k, [...(map.get(k) ?? []), row])
    }
    return map
  }
  const linesBy = group<Record<string, any>>(linesRes.data, 'request_id')
  const histBy = group<Record<string, any>>(histRes.data, 'request_id')
  const issuedBy = group<Record<string, any>>(issuedRes.data, 'additional_request_id')

  const requests: AddlRequest[] = rows.map(r => ({
    id: r.id,
    request_no: Number(r.request_no),
    purpose: r.purpose,
    replacement_grn_number: r.replacement_grn_number ?? null,
    replacement_jo_number: r.replacement_jo_number ?? null,
    replacement_non_reusable_qty: r.replacement_non_reusable_qty === null ? null : Number(r.replacement_non_reusable_qty),
    reason: r.reason,
    status: r.status,
    version: Number(r.version),
    requested_by_name: r.requested_by_name ?? null,
    requested_at: r.requested_at ?? null,
    issue_date: r.issue_date ?? null,
    issued_by_name: r.issued_by_name ?? null,
    issued_at: r.issued_at ?? null,
    lines: (linesBy.get(r.id) ?? []).map(l => ({
      line_no: Number(l.line_no),
      inventory_item_id: l.inventory_item_id,
      item_code: l.item_code ?? null,
      item_name: l.item_name ?? null,
      qty: Number(l.qty),
      uom: l.uom,
    })),
    issued_lines: (issuedBy.get(r.id) ?? []).map(l => ({
      item_code: l.item_code ?? null,
      item_name: l.item_name ?? null,
      issued_qty: Number(l.issued_qty),
      uom: l.uom ?? null,
      grn_number: l.grn_number ?? null,
      heat_no: l.heat_no ?? null,
      issue_date: l.additional_issue_date ?? null,
    })),
    history: (histBy.get(r.id) ?? []).map(h => ({
      id: h.id,
      action: h.action,
      reason: h.reason ?? null,
      old_values: h.old_values ?? null,
      new_values: h.new_values ?? null,
      acted_by_name: h.acted_by_name ?? null,
      acted_at: h.acted_at ?? null,
    })),
  }))
  return { setup_required: false, error: null, requests }
}

/** Strips the database's coded prefix so the user sees only the readable sentence. */
export function splitAddlError(message: string): { code: string | null; text: string } {
  const m = /^(PENDING_EXISTS|NOT_PENDING|STALE_REQUEST|ALREADY_ISSUED|CANCELLED|HEAT_MIX):\s*/.exec(message)
  return { code: m?.[1] ?? null, text: message.replace(/^(PENDING_EXISTS|NOT_PENDING|STALE_REQUEST|ALREADY_ISSUED|CANCELLED|HEAT_MIX):\s*/, '') }
}
