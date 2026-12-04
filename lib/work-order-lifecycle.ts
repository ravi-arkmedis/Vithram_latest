// Shared lifecycle rules for the Work Order form: what a saved Work Order may still do
// (edit, amend, hold, resume, cancel) and whether an amendment boundary has been crossed.

export const WO_SETUP_HINT =
  'Work order versions need database script 157_work_order_versions_lifecycle.sql to be run first.'

const ENDED_STATUSES = ['completed', 'cancelled', 'closed']
const AMENDABLE_STATUSES = ['released', 'on hold']

export const normStatus = (s: unknown) => String(s ?? '').trim().toLowerCase()
export const isDraftStatus = (s: unknown) => normStatus(s) === 'draft'
export const isEndedStatus = (s: unknown) => ENDED_STATUSES.includes(normStatus(s))

function isMissingRelation(error: any): boolean {
  if (!error) return false
  const msg = String(error.message ?? '')
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /does not exist|could not find the table|schema cache/i.test(msg)
  )
}

export type WoLocks = {
  // Human readable reasons, one per crossed boundary. Empty = nothing crossed.
  reasons: string[]
  storesIssue: boolean
  jobOrderExists: boolean
  jobOrderReleased: boolean
  executionStarted: boolean
  // Set when a check could not be completed; callers must treat this as locked.
  verifyError?: string
}

// Looks for downstream events that close the amendment window and the Cancel WO window.
// Tables that do not exist yet (module not installed) simply count as "no events".
export async function evaluateWoLocks(service: any, wo: any): Promise<WoLocks> {
  const reasons: string[] = []
  let storesIssue = false
  let jobOrderExists = false
  let jobOrderReleased = false
  let executionStarted = false
  let verifyError: string | undefined

  const fail = (what: string, error: any) => {
    if (!verifyError) verifyError = `Could not verify ${what}: ${error?.message ?? 'unknown error'}`
  }

  // Job Orders
  const { data: jos, error: joErr } = await service
    .from('job_orders')
    .select('id, status')
    .eq('work_order_id', wo.id)
  let joIds: string[] = []
  if (joErr) {
    if (!isMissingRelation(joErr)) fail('linked Job Orders', joErr)
  } else {
    const rows = jos ?? []
    joIds = rows.map((j: any) => j.id)
    jobOrderExists = rows.length > 0
    jobOrderReleased = rows.some((j: any) => !['draft', 'cancelled'].includes(normStatus(j.status)))
  }
  if (jobOrderReleased) reasons.push('A Job Order linked to this Work Order has been released.')
  else if (jobOrderExists) reasons.push('A Job Order has been created for this Work Order.')

  // Stores issues against the WO (or against its Job Orders)
  const issueTypes = ['WO_ISSUE', 'JO_ISSUE', 'ASSEMBLY_ISSUE']
  const { data: byWo, error: e1 } = await service
    .from('stores_transactions')
    .select('id')
    .eq('work_order_id', wo.id)
    .in('transaction_type', issueTypes)
    .limit(1)
  if (e1) {
    if (!isMissingRelation(e1)) fail('material issues', e1)
  } else if ((byWo ?? []).length > 0) storesIssue = true

  if (!storesIssue && joIds.length > 0) {
    const { data: byJo, error: e2 } = await service
      .from('stores_transactions')
      .select('id')
      .in('source_id', joIds)
      .in('transaction_type', issueTypes)
      .limit(1)
    if (e2) {
      if (!isMissingRelation(e2)) fail('material issues', e2)
    } else if ((byJo ?? []).length > 0) storesIssue = true
  }

  if (!storesIssue) {
    const { data: cons, error: e3 } = await service
      .from('wip_material_consumptions')
      .select('id')
      .eq('work_order_id', wo.id)
      .gt('issued_qty', 0)
      .limit(1)
    if (e3) {
      if (!isMissingRelation(e3)) fail('material issues', e3)
    } else if ((cons ?? []).length > 0) storesIssue = true
  }
  // Issue to Production (script 168). A missing table simply means no issue has been recorded yet.
  if (!storesIssue) {
    const { data: woIssue, error: e6 } = await service
      .from('stores_wo_issues')
      .select('id')
      .eq('work_order_id', wo.id)
      .limit(1)
    if (e6) {
      if (!isMissingRelation(e6)) fail('material issues', e6)
    } else if ((woIssue ?? []).length > 0) storesIssue = true
  }
  if (storesIssue) reasons.push('Material has been issued against this Work Order.')

  // Production execution
  if (
    normStatus(wo.status) === 'in process' ||
    normStatus(wo.status) === 'qc inspection' ||
    Number(wo.completed_qty) > 0 ||
    Number(wo.rejected_qty) > 0
  ) {
    executionStarted = true
  }
  if (!executionStarted) {
    const { data: ex, error: e4 } = await service
      .from('work_order_operation_executions')
      .select('id, status, actual_start, progress_pct')
      .eq('work_order_id', wo.id)
    if (e4) {
      if (!isMissingRelation(e4)) fail('production progress', e4)
    } else {
      executionStarted = (ex ?? []).some(
        (r: any) =>
          r.actual_start ||
          Number(r.progress_pct) > 0 ||
          ['in progress', 'completed'].includes(normStatus(r.status)),
      )
    }
  }
  if (!executionStarted) {
    const { data: sess, error: e5 } = await service
      .from('wip_production_sessions')
      .select('id')
      .eq('work_order_id', wo.id)
      .limit(1)
    if (e5) {
      if (!isMissingRelation(e5)) fail('production progress', e5)
    } else if ((sess ?? []).length > 0) executionStarted = true
  }
  if (executionStarted) reasons.push('Production has started on this Work Order.')

  return { reasons, storesIssue, jobOrderExists, jobOrderReleased, executionStarted, verifyError }
}

export type WoCapabilities = {
  canEdit: boolean
  canAmend: boolean
  canHold: boolean
  canResume: boolean
  canCancel: boolean
  amendBlockedReason: string | null
  cancelBlockedReason: string | null
}

export function deriveWoCapabilities(wo: any, locks: WoLocks): WoCapabilities {
  const status = normStatus(wo.status)
  const draft = status === 'draft'
  const ended = isEndedStatus(status)
  const locked = locks.reasons.length > 0 || !!locks.verifyError

  let amendBlockedReason: string | null = null
  if (draft) amendBlockedReason = 'Draft work orders are edited, not amended.'
  else if (ended) amendBlockedReason = `A ${wo.status} work order cannot be amended.`
  else if (!AMENDABLE_STATUSES.includes(status)) amendBlockedReason = `A work order in status ${wo.status} cannot be amended.`
  else if (locks.verifyError) amendBlockedReason = locks.verifyError
  else if (locks.reasons.length > 0) amendBlockedReason = `${locks.reasons[0]} Amendment is no longer available.`

  let cancelBlockedReason: string | null = null
  if (status !== 'released') cancelBlockedReason = 'Only a Released work order can be cancelled.'
  else if (locks.verifyError) cancelBlockedReason = locks.verifyError
  else if (locks.reasons.length > 0) cancelBlockedReason = `${locks.reasons[0]} Cancel WO is no longer available.`

  return {
    canEdit: draft,
    canAmend: amendBlockedReason === null,
    canHold: ['released', 'in process'].includes(status),
    canResume: status === 'on hold',
    canCancel: cancelBlockedReason === null,
    amendBlockedReason,
    cancelBlockedReason,
  }
}

// Fields compared for the amendment History evidence: [column, label].
export const AMEND_FIELDS: Array<[string, string]> = [
  ['priority', 'Priority'],
  ['customer_order_no', 'Customer Order No.'],
  ['customer_name', 'Customer Name'],
  ['bom_line_no', 'BOM Line No.'],
  ['component_code', 'Component Code'],
  ['component_name', 'Component Name'],
  ['uom', 'UOM'],
  ['work_order_qty', 'Work Order Qty'],
  ['routing_code', 'Routing'],
  ['routing_revision', 'Routing Revision'],
  ['total_operations', 'Total Operations'],
  ['estimated_hours', 'Estimated Hours'],
  ['planning_owner_id', 'Planning Owner'],
  ['production_owner_id', 'Production Owner'],
  ['planned_start_date', 'Planned Start Date'],
  ['target_completion_date', 'Target Completion Date'],
]

const show = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v))

export function diffWoFields(
  before: Record<string, any>,
  after: Record<string, any>,
): Array<{ field: string; previous: string; new: string }> {
  const out: Array<{ field: string; previous: string; new: string }> = []
  for (const [col, label] of AMEND_FIELDS) {
    const a = col.endsWith('qty') || col === 'estimated_hours' || col === 'total_operations'
      ? Number(before[col] ?? 0) : before[col] ?? null
    const b = col.endsWith('qty') || col === 'estimated_hours' || col === 'total_operations'
      ? Number(after[col] ?? 0) : after[col] ?? null
    if (String(a ?? '') !== String(b ?? '')) out.push({ field: label, previous: show(before[col]), new: show(after[col]) })
  }
  return out
}
