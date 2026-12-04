// Shared rules for Raw Material Testing rod identification. Used by the screen (early feedback)
// and by the API (authoritative) so the two cannot drift apart. The database function
// rmt_save_entries enforces the same rules again under a lock.
import { isWholeNumberUom } from '@/lib/grn-receipts'
import { validateQuantity } from '@/lib/inventory/stock-rules'

export const RMT_SETUP_HINT = 'Raw Material Testing needs database script 161_raw_material_testing.sql to be run first.'
export const RMT_SCREEN_KEY = '/dashboard/raw-material-testing'
export const HEAT_NO_MAX_LENGTH = 100

export interface RodInput {
  id?: string | null
  heat_no?: string | null
  material_qty?: string | number | null
}

export interface RodPayload {
  id: string | null
  heat_no: string | null
  material_qty: number | null
}

export const rmtDecimals = (uom: string | null | undefined) => (isWholeNumberUom(uom) ? 0 : 3)

export const isHeatBlank = (v: unknown) => String(v ?? '').trim() === ''
export const isQtyBlank = (v: unknown) => v === null || v === undefined || String(v).trim() === ''

/** Validates every submitted rod. Blank Heat Number or blank Material Qty is allowed (saved as incomplete). */
export function validateRods(
  rods: RodInput[],
  uom: string | null | undefined,
): { ok: true; rods: RodPayload[] } | { ok: false; error: string } {
  const decimals = rmtDecimals(uom)
  const seen = new Set<string>()
  const out: RodPayload[] = []

  for (let i = 0; i < rods.length; i++) {
    const r = rods[i]
    const label = `Rod ${i + 1}`
    const heat = String(r.heat_no ?? '').trim()
    if (heat.length > HEAT_NO_MAX_LENGTH) {
      return { ok: false, error: `${label}: Heat Number can be at most ${HEAT_NO_MAX_LENGTH} characters.` }
    }
    if (heat) {
      const key = heat.toLowerCase()
      if (seen.has(key)) return { ok: false, error: `${label}: Heat Number ${heat} is entered more than once.` }
      seen.add(key)
    }

    let qty: number | null = null
    if (!isQtyBlank(r.material_qty)) {
      const check = validateQuantity(r.material_qty, decimals, `${label} Material Qty`, uom)
      if (!check.ok) return { ok: false, error: check.error }
      if (check.value <= 0) return { ok: false, error: `${label}: Material Qty must be greater than zero.` }
      qty = check.value
    }

    if (!heat && qty === null) {
      return { ok: false, error: `${label}: enter a Heat Number or Material Qty, or remove the row.` }
    }
    out.push({ id: r.id ? String(r.id) : null, heat_no: heat || null, material_qty: qty })
  }
  return { ok: true, rods: out }
}

export interface RodEntry {
  id: string
  heat_no: string | null
  material_qty: number | null
  uom: string | null
  complete: boolean
  locked: boolean
  lock_reason: string | null
  qc_status: 'Pending' | 'Approved' | 'Rejected' | null
  stock_received_qty: number
  updated_by_name: string | null
  updated_at: string | null
  progress?: HeatProgress | null
}

export interface TestingLineSummary {
  line_id: string
  grn_id: string
  grn_number: string | null
  receipt_date: string | null
  supplier_name: string | null
  item_code: string | null
  item_name: string | null
  uom: string | null
  received_qty: number
  rod_count: number
  recorded_qty: number
  heat_summary?: HeatSummary
  /** Heat Numbers saved on this receipt line; used only so the list search can find a record by Heat Number. */
  heat_numbers?: string[]
}

// ─── Sample sending and external laboratory reports (script 162) ─────────────────────────
export const RMT_SENDING_SETUP_HINT =
  'Sample sending and laboratory reports need database script 162_raw_material_testing_sending_and_reports.sql to be run first.'
export const RMT_REPORT_BUCKET = 'rmt-reports'
export const TESTS_OPTIONS = ['UT', 'Chemical', 'Both'] as const
export type TestsOption = (typeof TESTS_OPTIONS)[number]
export const isTestsOption = (v: unknown): v is TestsOption => TESTS_OPTIONS.includes(v as TestsOption)

// Report files: PDF, JPG and PNG only. The size limit is the existing shared attachment limit (20 MB, lib/po-attachments.ts);
// the real limit enforced on the new bucket is the 20 MB file_size_limit set in script 162 and is not yet verified in production.
export const RMT_REPORT_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
}
export const RMT_REPORT_ACCEPT = '.pdf,.jpg,.jpeg,.png'

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** Today's date (YYYY-MM-DD) in the company timezone, matching the database checks in script 162. */
export function todayIst(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
}

/** Normalises an optional date input. Returns null for blank, undefined for an invalid value. */
export function parseOptionalDate(v: unknown): string | null | undefined {
  const s = String(v ?? '').trim()
  if (!s) return null
  return DATE_RE.test(s) && !Number.isNaN(Date.parse(s)) ? s : undefined
}

export interface SendingState {
  id: string
  status: 'Draft' | 'Sent'
  testing_lab: string | null
  sample_sent_date: string | null
  sent_at: string | null
  sent_by_name: string | null
}

export interface SendingResponse {
  sending: SendingState | null
  tests: Record<string, TestsOption | null>
  labs: string[]
  today: string
  receipt_date: string | null
  can_edit: boolean
}

export interface ReportHeatLink {
  entry_id: string
  heat_no: string | null
  tests_covered: TestsOption | null
}

export interface ReportRow {
  id: string
  report_number: string | null
  report_date: string | null
  report_received_date: string | null
  file_name: string | null
  file_size: number | null
  has_file: boolean
  complete: boolean
  missing: string[]
  locked: boolean
  heats: ReportHeatLink[]
  created_by_name: string | null
  created_at: string | null
}

export interface HeatReportStatus {
  entry_id: string
  heat_no: string | null
  tests_requested: TestsOption | null
  ut_covered: boolean
  chemical_covered: boolean
  complete: boolean
  locked: boolean
}

export interface ReportsResponse {
  sent: boolean
  sample_sent_date: string | null
  today: string
  reports: ReportRow[]
  heats: HeatReportStatus[]
  can_edit: boolean
}

// ─── Heat-wise progress and Quality Decision (script 163) ────────────────────────────────
export const RMT_DECISION_SETUP_HINT =
  'Quality decisions need database script 163_raw_material_testing_quality_decision.sql to be run first.'

export type SendingLabel = 'Not Sent' | 'Sent'
export type ReportPhase = 'none' | 'pending' | 'partial' | 'complete'
export type DecisionLabel = 'Pending' | 'Approved for Use' | 'Rejected'

export interface HeatLinkInput {
  has_file: boolean
  report_number: string | null
  report_date: string | null
  tests_covered: TestsOption | null
}

export interface HeatProgressInput {
  tests_requested: TestsOption | null
  sent: boolean
  sample_sent_date: string | null
  links: HeatLinkInput[]
  /** grn_line_heat_sources.qc_status; null when the heat has no Heat Number + Material Qty pair saved yet. */
  qc_status: 'Pending' | 'Approved' | 'Rejected' | null
  decided_by_name: string | null
  decided_at: string | null
  rejection_reason: string | null
  stock_received_qty: number
}

export interface HeatProgress {
  sample_sending: SendingLabel
  sample_sent_date: string | null
  report_phase: ReportPhase
  /** Display text: '—', 'Reports Pending', 'Partially Received — …' or 'Reports Complete'. */
  report_label: string
  missing: string[]
  decision: DecisionLabel
  decided_by_name: string | null
  decided_at: string | null
  rejection_reason: string | null
  identified: boolean
  received_into_stock: boolean
  can_approve: boolean
  can_reject: boolean
  can_correct: boolean
}

const linkMissing = (l: HeatLinkInput) => {
  const m: string[] = []
  if (!l.has_file) m.push('Report file')
  if (!l.report_number) m.push('Report Number')
  if (!l.report_date) m.push('Report Date')
  if (!l.tests_covered) m.push('Tests Covered')
  return m
}

/**
 * Single derivation of a heat's progress from saved records. Mirrors rmt_heat_report_status (script 162): a report counts
 * only with a file, Report Number, Report Date and a Tests Covered value for THIS heat; covered tests are counted, not files.
 * Approval is always re-checked in the database (rmt_decide_heat); this is for display and for enabling the button.
 */
export function deriveHeatProgress(i: HeatProgressInput): HeatProgress {
  const identified = i.qc_status !== null
  const decision: DecisionLabel =
    i.qc_status === 'Approved' ? 'Approved for Use' : i.qc_status === 'Rejected' ? 'Rejected' : 'Pending'

  let phase: ReportPhase = 'none'
  let label = '—'
  const missing: string[] = []

  if (i.sent) {
    const complete = i.links.filter(l => linkMissing(l).length === 0)
    const ut = complete.some(l => l.tests_covered === 'UT' || l.tests_covered === 'Both')
    const chem = complete.some(l => l.tests_covered === 'Chemical' || l.tests_covered === 'Both')
    const needUt = i.tests_requested === 'UT' || i.tests_requested === 'Both'
    const needChem = i.tests_requested === 'Chemical' || i.tests_requested === 'Both'
    const covered = i.tests_requested !== null && (!needUt || ut) && (!needChem || chem)

    if (i.links.length === 0) {
      phase = 'pending'
      label = 'Reports Pending'
      missing.push('No laboratory report has been saved for this heat')
    } else if (covered) {
      phase = 'complete'
      label = 'Reports Complete'
    } else {
      phase = 'partial'
      const parts: string[] = []
      const fields = [...new Set(i.links.flatMap(linkMissing))]
      if (fields.length > 0) parts.push(`Report details incomplete — ${fields.map(f => `${f} missing`).join(', ')}`)
      const pendingTests = [needUt && !ut ? 'UT' : null, needChem && !chem ? 'Chemical' : null].filter(Boolean)
      if (pendingTests.length > 0) parts.push(`${pendingTests.join(' and ')} pending`)
      if (i.tests_requested === null) parts.push('Tests Requested not recorded')
      missing.push(...parts)
      label = `Partially Received — ${parts.join('; ')}`
    }
  }

  const received = i.stock_received_qty > 0
  return {
    sample_sending: i.sent ? 'Sent' : 'Not Sent',
    sample_sent_date: i.sent ? i.sample_sent_date : null,
    report_phase: phase,
    report_label: label,
    missing,
    decision,
    decided_by_name: decision === 'Pending' ? null : i.decided_by_name,
    decided_at: decision === 'Pending' ? null : i.decided_at,
    rejection_reason: decision === 'Rejected' ? i.rejection_reason : null,
    identified,
    received_into_stock: received,
    can_approve: identified && i.sent && phase === 'complete' && decision === 'Pending',
    can_reject: identified && decision === 'Pending',
    can_correct: identified && decision !== 'Pending' && !received,
  }
}

export interface HeatSummary {
  total: number
  not_sent: number
  /** Reports Pending plus Partially Received / Incomplete. */
  reports_open: number
  /** Reports Complete with the decision still Pending. */
  awaiting_decision: number
  approved: number
  rejected: number
}

export function summariseHeats(list: HeatProgress[]): HeatSummary {
  const s: HeatSummary = { total: list.length, not_sent: 0, reports_open: 0, awaiting_decision: 0, approved: 0, rejected: 0 }
  for (const p of list) {
    if (p.sample_sending === 'Not Sent') s.not_sent += 1
    if (p.sample_sending === 'Sent' && p.decision === 'Pending' && (p.report_phase === 'pending' || p.report_phase === 'partial')) s.reports_open += 1
    if (p.decision === 'Pending' && p.report_phase === 'complete') s.awaiting_decision += 1
    if (p.decision === 'Approved for Use') s.approved += 1
    if (p.decision === 'Rejected') s.rejected += 1
  }
  return s
}

export type ProgressFilter = 'all' | 'not_sent' | 'reports_open' | 'awaiting_decision' | 'approved' | 'rejected'

export const PROGRESS_FILTERS: { value: ProgressFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'not_sent', label: 'Not Sent' },
  { value: 'reports_open', label: 'Reports Pending / Incomplete' },
  { value: 'awaiting_decision', label: 'Awaiting Quality Decision' },
  { value: 'approved', label: 'Approved for Use' },
  { value: 'rejected', label: 'Rejected' },
]

/** A record matches when it contains at least one heat meeting the selected condition. */
export function matchesProgressFilter(s: HeatSummary | undefined, f: ProgressFilter): boolean {
  if (f === 'all') return true
  if (!s) return false
  return s[f] > 0
}

export interface DecisionHistoryRow {
  id: string
  entry_id: string
  heat_no: string | null
  event: 'Approved' | 'Rejected' | 'Correction Withdrawn'
  rejection_reason: string | null
  correction_reason: string | null
  previous_decision: string | null
  previous_rejection_reason: string | null
  previous_decided_by_name: string | null
  previous_decided_at: string | null
  user_name: string | null
  created_at: string
}

export const DECISION_REASON_MAX = 500

// ─── Correct Entry and History (script 164) ──────────────────────────────────────────────
export const RMT_CORRECTION_SETUP_HINT =
  'Correct Entry and the activity History need database script 164_raw_material_testing_correction_and_history.sql to be run first.'

/** One read-only row of the History table below Quality Decision. */
export interface HistoryEvent {
  id: string
  recorded_at: string
  recorded_by: string | null
  heat_numbers: string[]
  action: string
  details: string
}

export interface CorrectionReportContext {
  id: string
  report_number: string | null
  report_date: string | null
  report_received_date: string | null
  file_name: string | null
  has_file: boolean
  /** This heat's own Tests Covered on the report. */
  tests_covered: TestsOption | null
  /** Other heats that share this report (never changed from here). */
  shared_with: string[]
  /** Set when Report Number / dates / file cannot be changed through this heat. */
  fields_locked_reason: string | null
  /** Removing this heat's link is possible only while another heat still uses the report. */
  can_unlink: boolean
}

export interface CorrectionContext {
  entry_id: string
  eligible: boolean
  blocked_reason: string | null
  can_edit: boolean
  decision: DecisionLabel
  heat_no: string | null
  material_qty: number | null
  tests_requested: TestsOption | null
  testing_lab: string | null
  sample_sent_date: string | null
  /** Other heats that share the one sending (Testing Lab / Sample Sent Date). */
  sending_shared_with: string[]
  sending_locked_reason: string | null
  /** Material Qty already recorded against the other heats of the line. */
  other_qty: number
  today: string
  receipt_date: string | null
  line: {
    grn_number: string | null
    supplier_name: string | null
    item_code: string | null
    item_name: string | null
    uom: string | null
    received_qty: number
  }
  reports: CorrectionReportContext[]
}

export interface CorrectionReportInput {
  report_id: string | null
  unlink: boolean
  report_number: string
  report_date: string | null
  report_received_date: string | null
  tests_covered: TestsOption | ''
  file: { id: string; name: string } | null
}

export interface CorrectionInput {
  entry_id: string
  reason: string
  heat_no: string
  material_qty: string | number
  tests_requested: string
  testing_lab: string
  sample_sent_date: string | null
  reports: CorrectionReportInput[]
}
