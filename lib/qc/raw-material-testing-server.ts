import { createClient as createServiceClient, type SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import {
  RMT_SCREEN_KEY,
  deriveHeatProgress,
  isTestsOption,
  type HeatLinkInput,
  type HeatProgress,
  type HistoryEvent,
} from '@/lib/qc/raw-material-testing'

export function getServiceClient() {
  return createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
}

const QUALITY_ROLES = ['owner', 'incoming_qc', 'final_qc', 'qms']
const QC_SCREEN_KEY = '/dashboard/quality-inspection'

/** Same people who may record QC results, or anyone assigned the Raw Material Testing screen. */
export async function canEditRawMaterialTesting(service: SupabaseClient, userId: string): Promise<boolean> {
  const { data: profile } = await service.from('profiles').select('role').eq('id', userId).maybeSingle()
  if (profile?.role && QUALITY_ROLES.includes(profile.role)) return true
  const { data: assigned } = await service
    .from('user_screen_access')
    .select('screen_key')
    .eq('user_id', userId)
    .in('screen_key', [RMT_SCREEN_KEY, QC_SCREEN_KEY])
    .limit(1)
  return !!assigned && assigned.length > 0
}

export async function getSessionUser() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user
}

export const isMissingObject = (err: { code?: string; message?: string } | null | undefined) =>
  !!err && (err.code === '42P01' || err.code === '42883' || err.code === 'PGRST202' || err.code === 'PGRST205')

export const isRawMaterialTypeName = (name: unknown) => String(name ?? '').trim().toLowerCase() === 'raw material'

const chunk = <T,>(list: T[], size = 100) => {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

/**
 * Ids of the given GRN Item lines that belong to Raw Material Testing instead of ordinary QC: a created Purchase Order
 * receipt line whose saved Item Master Item Type is Raw Material and which requires QC (the same rule the testing list uses).
 * The decision is read from the Item Master at call time; the Item's QC Required value is never changed.
 * Throws on a failed lookup so a caller never treats "could not check" as "ordinary line".
 */
export async function findRawMaterialTestingLineIds(
  service: SupabaseClient,
  grns: { id: string; source_type?: string | null; status?: string | null }[],
  lines: Record<string, any>[],
): Promise<Set<string>> {
  const poGrnIds = new Set(
    grns
      .filter(g => g.source_type === 'PO' && !['draft', 'cancelled'].includes(String(g.status ?? '').trim().toLowerCase()))
      .map(g => g.id),
  )
  const candidates = lines.filter(l => poGrnIds.has(l.grn_id) && l.qc_required === true && String(l.item_code ?? '').trim() !== '')
  const result = new Set<string>()
  if (candidates.length === 0) return result

  const codes = [...new Set(candidates.map(l => String(l.item_code).trim()))]
  const rawMaterialCodes = new Set<string>()
  for (const slice of chunk(codes)) {
    const { data, error } = await service.from('inventory_items').select('item_code, inventory_item_types ( name )').in('item_code', slice)
    if (error) throw new Error(error.message || 'Unable to check the Item Type of the received items.')
    for (const row of (data ?? []) as any[]) {
      const type = Array.isArray(row.inventory_item_types) ? row.inventory_item_types[0] : row.inventory_item_types
      if (isRawMaterialTypeName(type?.name)) rawMaterialCodes.add(String(row.item_code).trim().toLowerCase())
    }
  }
  for (const l of candidates) {
    if (rawMaterialCodes.has(String(l.item_code).trim().toLowerCase())) result.add(l.id)
  }
  return result
}

/**
 * Raw-material lines that were already processed through the ORDINARY path (older misrouted receipts):
 *  - ordinary Save QC Results left an audit row naming the line (accepted / rejected quantities alone are not used,
 *    because Raw Material Testing decisions also write those line totals), or
 *  - ordinary GRN stock posting left a stock source row with no testing heat, or
 *  - the line has an ordinary inspection status and no heat rows.
 * Read-only; a failed lookup throws so a line is never silently treated as clean.
 */
export async function findOrdinaryProcessedLineIds(
  service: SupabaseClient,
  lines: Record<string, any>[],
): Promise<Set<string>> {
  const result = new Set<string>()
  if (lines.length === 0) return result
  const lineIds = lines.map(l => l.id as string)
  const grnIds = [...new Set(lines.map(l => l.grn_id as string))]
  const guard = (error: { code?: string; message?: string } | null) => {
    if (error && !isMissingObject(error)) throw new Error(error.message || 'Unable to check earlier QC / stock records.')
  }

  const withHeats = new Set<string>()
  for (const ids of chunk(lineIds)) {
    const { data, error } = await service.from('grn_line_heat_sources').select('grn_line_item_id').in('grn_line_item_id', ids)
    guard(error)
    for (const h of data ?? []) withHeats.add(h.grn_line_item_id)
  }

  const audited = new Set<string>()
  for (const ids of chunk(grnIds)) {
    const { data, error } = await service.from('grn_qc_audit').select('changes').in('grn_id', ids)
    guard(error)
    for (const row of data ?? []) {
      for (const c of Array.isArray(row.changes) ? row.changes : []) {
        if (c?.line_id) audited.add(String(c.line_id))
      }
    }
  }

  const ordinaryStock = new Set<string>()
  for (const ids of chunk(lineIds)) {
    const { data, error } = await service
      .from('inventory_stock_sources')
      .select('grn_line_item_id, testing_entry_id')
      .in('grn_line_item_id', ids)
    guard(error)
    for (const s of data ?? []) if (!s.testing_entry_id) ordinaryStock.add(s.grn_line_item_id)
  }

  for (const l of lines) {
    if (
      audited.has(l.id) ||
      ordinaryStock.has(l.id) ||
      (String(l.inspection_status ?? 'Pending') !== 'Pending' && !withHeats.has(l.id))
    ) {
      result.add(l.id)
    }
  }
  return result
}

const dateOnly = (v: unknown) => (v ? String(v).slice(0, 10) : null)

/**
 * Heat-wise progress for the given rods, derived only from saved records (sending, reports, heat Quality status).
 * Tables from scripts 162 / 163 that are not created yet count as "nothing recorded" rather than failing the screen.
 */
export async function loadHeatProgress(
  service: SupabaseClient,
  entries: { id: string; grn_line_item_id: string; tests_requested?: string | null }[],
): Promise<Map<string, HeatProgress>> {
  const result = new Map<string, HeatProgress>()
  if (entries.length === 0) return result

  const lineIds = [...new Set(entries.map(e => e.grn_line_item_id))]
  const entryIds = entries.map(e => e.id)

  // A table that does not exist yet means "nothing recorded"; any other failure must surface, never look like empty progress.
  const guard = (error: { code?: string; message?: string } | null) => {
    if (error && !isMissingObject(error)) throw new Error(error.message || 'Unable to load heat progress.')
  }

  const sendings = new Map<string, { status: string; sample_sent_date: string | null }>()
  for (const ids of chunk(lineIds)) {
    const { data, error } = await service.from('rmt_sendings').select('grn_line_item_id, status, sample_sent_date').in('grn_line_item_id', ids)
    guard(error)
    for (const r of data ?? []) sendings.set(r.grn_line_item_id, { status: r.status, sample_sent_date: dateOnly(r.sample_sent_date) })
  }

  const links = new Map<string, { report_id: string; tests_covered: string | null }[]>()
  const reportIds = new Set<string>()
  for (const ids of chunk(entryIds)) {
    const { data, error } = await service.from('rmt_report_heats').select('report_id, entry_id, tests_covered').in('entry_id', ids)
    guard(error)
    for (const l of data ?? []) {
      const list = links.get(l.entry_id) ?? []
      list.push({ report_id: l.report_id, tests_covered: l.tests_covered })
      links.set(l.entry_id, list)
      reportIds.add(l.report_id)
    }
  }
  const reports = new Map<string, { file_path: string | null; report_number: string | null; report_date: string | null }>()
  for (const ids of chunk([...reportIds])) {
    const { data, error } = await service.from('rmt_reports').select('id, file_path, report_number, report_date').in('id', ids)
    guard(error)
    for (const r of data ?? []) {
      reports.set(r.id, { file_path: r.file_path ?? null, report_number: r.report_number ?? null, report_date: dateOnly(r.report_date) })
    }
  }

  const heatSources = new Map<string, { qc_status: 'Pending' | 'Approved' | 'Rejected'; stock_received_qty: number }>()
  for (const ids of chunk(entryIds)) {
    const { data, error } = await service.from('grn_line_heat_sources').select('testing_entry_id, qc_status, stock_received_qty').in('testing_entry_id', ids)
    guard(error)
    for (const h of data ?? []) {
      heatSources.set(h.testing_entry_id, { qc_status: h.qc_status, stock_received_qty: Number(h.stock_received_qty) || 0 })
    }
  }

  const decisions = new Map<string, { decided_by_name: string | null; decided_at: string | null; rejection_reason: string | null }>()
  for (const ids of chunk(entryIds)) {
    const { data, error } = await service.from('rmt_heat_decisions').select('entry_id, decided_by_name, decided_at, rejection_reason').in('entry_id', ids)
    guard(error)
    for (const d of data ?? []) {
      decisions.set(d.entry_id, { decided_by_name: d.decided_by_name ?? null, decided_at: d.decided_at ?? null, rejection_reason: d.rejection_reason ?? null })
    }
  }

  for (const e of entries) {
    const sending = sendings.get(e.grn_line_item_id)
    const hs = heatSources.get(e.id)
    const dec = decisions.get(e.id)
    const linkInputs: HeatLinkInput[] = (links.get(e.id) ?? []).map(l => {
      const r = reports.get(l.report_id)
      return {
        has_file: !!r?.file_path,
        report_number: r?.report_number ?? null,
        report_date: r?.report_date ?? null,
        tests_covered: isTestsOption(l.tests_covered) ? l.tests_covered : null,
      }
    })
    result.set(
      e.id,
      deriveHeatProgress({
        tests_requested: isTestsOption(e.tests_requested) ? e.tests_requested : null,
        sent: sending?.status === 'Sent',
        sample_sent_date: sending?.sample_sent_date ?? null,
        links: linkInputs,
        qc_status: hs?.qc_status ?? null,
        decided_by_name: dec?.decided_by_name ?? null,
        decided_at: dec?.decided_at ?? null,
        rejection_reason: dec?.rejection_reason ?? null,
        stock_received_qty: hs?.stock_received_qty ?? 0,
      }),
    )
  }
  return result
}

const fmtDate = (v: unknown) => {
  if (!v) return '—'
  const d = new Date(String(v))
  return Number.isNaN(d.getTime())
    ? String(v)
    : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })
}

const shown = (v: unknown) => (v === null || v === undefined || String(v) === '' ? 'not set' : String(v))

function correctionDetails(row: Record<string, any>): string {
  const json = (row.details_json ?? {}) as {
    changes?: { field: string; old?: string | null; new?: string | null; old_path?: string | null }[]
    decision_withdrawn?: boolean
    previous_decision?: { decision?: string; decided_by_name?: string | null; decided_at?: string | null; rejection_reason?: string | null } | null
  }
  const parts: string[] = [`Reason: ${row.reason ?? '—'}`]
  const changes = json.changes ?? []
  if (changes.length === 0) parts.push('No detail was changed')
  for (const c of changes) {
    if (c.old === null || c.old === undefined) parts.push(`${c.field}: ${shown(c.new)}`)
    else parts.push(`${c.field}: ${shown(c.old)} → ${shown(c.new)}${c.old_path ? ' (earlier file kept)' : ''}`)
  }
  const prev = json.previous_decision
  if (json.decision_withdrawn && prev) {
    const label = prev.decision === 'Approved' ? 'Approved for Use' : (prev.decision ?? 'Decision')
    parts.push(
      `Earlier decision withdrawn: ${label}${prev.rejection_reason ? ` (${prev.rejection_reason})` : ''}` +
        `${prev.decided_by_name ? `, decided by ${prev.decided_by_name} on ${fmtDate(prev.decided_at)}` : ''}; Quality Decision is Pending again`,
    )
  } else {
    parts.push('No Quality decision was in effect to withdraw')
  }
  return parts.join('. ')
}

const ACTIVITY_LABELS: Record<string, string> = {
  'Heat Identified': 'Heat Identified',
  'Heat Details Changed': 'Heat Details Changed',
  'Sending Details Saved': 'Sample Sending Details Saved',
  'Sample Sending Recorded': 'Sample Sending Recorded',
  'Report Added': 'Report Added',
  'Report Changed': 'Report Changed',
  Correction: 'Correct Entry',
}

/**
 * Read-only History for a receipt line: identification, sending, reports and corrections (script 164) merged with Quality
 * decisions (script 163), newest first. A table that does not exist yet contributes nothing; any other failure is returned
 * as an error so the screen never shows a failed load as an empty History.
 */
export async function loadHistory(service: SupabaseClient, lineId: string): Promise<{ events: HistoryEvent[]; error: string | null }> {
  const events: (HistoryEvent & { sort: number })[] = []

  const { data: entries, error: entriesError } = await service
    .from('raw_material_testing_entries')
    .select('id, heat_no')
    .eq('grn_line_item_id', lineId)
  if (entriesError) return { events: [], error: entriesError.message }
  const currentHeat = new Map<string, string | null>((entries ?? []).map(e => [e.id as string, (e.heat_no as string | null) ?? null]))
  const withCurrent = (stored: string[], ids: string[]) => {
    if (ids.length === 1 && stored.length === 1) {
      const now = currentHeat.get(ids[0])
      if (now && now !== stored[0]) return [`${stored[0]} (now ${now})`]
    }
    return stored
  }

  const decisions = await service
    .from('rmt_decision_history')
    .select('*')
    .eq('grn_line_item_id', lineId)
    .order('created_at', { ascending: false })
    .limit(200)
  if (decisions.error && !isMissingObject(decisions.error)) return { events: [], error: decisions.error.message }
  for (const h of decisions.data ?? []) {
    const withdrawn = h.event === 'Correction Withdrawn'
    const details = withdrawn
      ? `Reason: ${h.correction_reason ?? '—'}. Earlier decision withdrawn: ${h.previous_decision === 'Approved' ? 'Approved for Use' : (h.previous_decision ?? '—')}` +
        `${h.previous_rejection_reason ? ` (${h.previous_rejection_reason})` : ''}` +
        `${h.previous_decided_by_name ? `, decided by ${h.previous_decided_by_name} on ${fmtDate(h.previous_decided_at)}` : ''}`
      : h.event === 'Rejected'
        ? `Rejection Reason: ${h.rejection_reason ?? '—'}`
        : 'Approved for Use. No stock was added; Stores receives approved quantity separately.'
    events.push({
      id: `d-${h.id}`,
      recorded_at: h.created_at,
      recorded_by: h.user_name ?? null,
      heat_numbers: withCurrent(h.heat_no ? [h.heat_no] : [], h.entry_id ? [h.entry_id] : []),
      action: withdrawn ? 'Decision Withdrawn (Correct Entry)' : h.event === 'Approved' ? 'Approved for Use' : h.event,
      details,
      sort: new Date(h.created_at).getTime(),
    })
  }

  const activity = await service
    .from('rmt_activity_log')
    .select('*')
    .eq('grn_line_item_id', lineId)
    .order('created_at', { ascending: false })
    .limit(300)
  if (activity.error && !isMissingObject(activity.error)) return { events: [], error: activity.error.message }
  for (const a of activity.data ?? []) {
    const stored: string[] = Array.isArray(a.heat_nos) ? a.heat_nos : []
    const ids: string[] = Array.isArray(a.entry_ids) ? a.entry_ids : []
    events.push({
      id: `a-${a.id}`,
      recorded_at: a.created_at,
      recorded_by: a.user_name ?? null,
      heat_numbers: withCurrent(stored, ids),
      action: ACTIVITY_LABELS[a.event] ?? a.event,
      details: a.event === 'Correction' ? correctionDetails(a) : (a.details ?? ''),
      sort: new Date(a.created_at).getTime(),
    })
  }

  events.sort((x, y) => y.sort - x.sort)
  return { events: events.slice(0, 300).map(({ sort: _sort, ...rest }) => rest), error: null }
}
