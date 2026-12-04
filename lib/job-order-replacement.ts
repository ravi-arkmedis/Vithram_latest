import type { JoMaterialSource, JoMaterialSourceRow } from '@/lib/job-order-server'

/** Direct Replacement Job Order helpers. Everything here is read-only; nothing is created, reserved or moved. */

export const JO_REPLACEMENT_SETUP_HINT =
  'Replacement Job Orders need database script 190_job_order_direct_replacement.sql to be run first. Nothing was saved.'

export interface ReplacementNeed {
  grn_line_item_id: string
  grn_id: string
  grn_number: string | null
  source_jo_id: string
  source_jo_number: string | null
  inventory_item_id: string | null
  component_code: string | null
  component_name: string | null
  uom: string | null
  non_reusable_qty: number
  /** A Draft (or On Hold, unsent) replacement JO that already exists for this need. */
  existing_jo_id: string | null
  existing_jo_number: string | null
}

export interface ReplacementChoiceGroup {
  inventory_item_id: string | null
  material_code: string | null
  options: JoMaterialSourceRow[]
}

export interface ReplacementMaterialSource extends JoMaterialSource {
  replacement: { request_id: string; request_no: number; status: string } | null
  /** Items that have several eligible new Stores issues: Production chooses among these only. */
  choices: ReplacementChoiceGroup[]
  unresolved_choices: boolean
  /** Why no material can be carried yet (no request / not issued), or null. */
  waiting_reason: string | null
}

const num = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}
const round3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000

function rpcFunctionMissing(error: { code?: string; message?: string } | null | undefined): boolean {
  return Boolean(error) && (
    error!.code === 'PGRST202'
    || error!.code === '42883'
    || /could not find the function|does not exist/i.test(error!.message ?? '')
  )
}

/** Outstanding non-reusable QC needs of one Work Order (unsent replacement only). */
export async function getReplacementNeeds(
  service: any,
  workOrderId: string,
): Promise<{ needs: ReplacementNeed[]; setupMissing: boolean; error: string | null }> {
  const { data, error } = await service.rpc('jo_replacement_needs', { p_work_order_id: workOrderId })
  if (error) {
    if (rpcFunctionMissing(error)) return { needs: [], setupMissing: true, error: JO_REPLACEMENT_SETUP_HINT }
    return { needs: [], setupMissing: false, error: `Replacement needs could not be read: ${error.message}` }
  }
  const needs: ReplacementNeed[] = (data ?? []).map((r: any) => ({
    grn_line_item_id: r.grn_line_item_id,
    grn_id: r.grn_id,
    grn_number: r.grn_number ?? null,
    source_jo_id: r.source_jo_id,
    source_jo_number: r.source_jo_number ?? null,
    inventory_item_id: r.inventory_item_id ?? null,
    component_code: r.component_code ?? null,
    component_name: r.component_name ?? null,
    uom: r.uom ?? null,
    non_reusable_qty: round3(num(r.non_reusable_qty)),
    existing_jo_id: r.existing_jo_id ?? null,
    existing_jo_number: r.existing_jo_number ?? null,
  }))
  return { needs, setupMissing: false, error: null }
}

/** The first saved routing operation of the Work Order (the only operation a replacement JO may use). */
export async function getFirstWoOperationId(service: any, workOrderId: string): Promise<string | null> {
  const { data, error } = await service
    .from('work_order_routing_operations')
    .select('id')
    .eq('work_order_id', workOrderId)
    .order('seq_no', { ascending: true })
    .limit(1)
  if (error || !data || data.length === 0) return null
  return data[0].id as string
}

/**
 * Material of a replacement JO: only the NEW Stores issue made against the Replacement request for this exact
 * rejected receipt line. Original issue lines are never read here.
 */
export async function getReplacementMaterialSource(
  service: any,
  input: { workOrderId: string; grnLineItemId: string; excludeJoId?: string | null; chosenLineIds?: string[] },
): Promise<ReplacementMaterialSource> {
  const base: ReplacementMaterialSource = {
    normal_first_jo: true, rows: [], missing: [], has_plan: false, issue_date: null, error: null,
    replacement: null, choices: [], unresolved_choices: false, waiting_reason: null,
  }

  const { data: reqs, error: reqErr } = await service
    .from('wo_additional_material_requests')
    .select('id, request_no, status')
    .eq('work_order_id', input.workOrderId)
    .eq('purpose', 'Replacement')
    .eq('replacement_grn_line_item_id', input.grnLineItemId)
    .in('status', ['Pending', 'Issued'])
    .order('request_no', { ascending: false })
    .limit(1)
  if (reqErr) {
    return { ...base, error: 'Replacement material requests could not be read (run database script 189_wo_additional_material_requests.sql).' }
  }
  const req = (reqs ?? [])[0]
  if (!req) {
    return {
      ...base,
      waiting_reason: 'No Replacement material request exists for this rejection. Raise one from the Work Order Raw Materials section (Request Additional Material, Purpose = Replacement).',
    }
  }
  base.replacement = { request_id: req.id, request_no: req.request_no, status: req.status }

  const { data: reqLines, error: rlErr } = await service
    .from('wo_additional_material_request_lines')
    .select('inventory_item_id, item_code, item_name, qty, uom, line_no')
    .eq('request_id', req.id)
    .order('line_no', { ascending: true })
  if (rlErr) return { ...base, error: `The Replacement request lines could not be read: ${rlErr.message}` }
  const requested = (reqLines ?? []) as Record<string, any>[]

  const toMissing = (l: Record<string, any>) => ({
    item_code: l.item_code ?? null, item_name: l.item_name ?? null, planned_qty: num(l.qty), uom: l.uom ?? null,
  })

  if (req.status !== 'Issued') {
    return {
      ...base,
      missing: requested.map(toMissing),
      waiting_reason: 'Stores has not issued the new replacement material yet. A request is not an issue or a reservation.',
    }
  }

  const { data: lineRows, error: linesErr } = await service
    .from('stores_wo_issue_lines')
    .select('id, issue_id, line_no, inventory_item_id, item_code, item_name, issued_qty, uom, stock_source_id, material_issue_id, grn_id, grn_number, grn_line_item_id, heat_source_id, testing_entry_id, heat_no, additional_issue_date')
    .eq('additional_request_id', req.id)
    .order('line_no', { ascending: true })
  if (linesErr) return { ...base, error: `The new Stores issue lines could not be read: ${linesErr.message}` }
  const lines = (lineRows ?? []) as Record<string, any>[]
  if (lines.length === 0) {
    return { ...base, missing: requested.map(toMissing), waiting_reason: 'The new Stores issue for this request could not be found.' }
  }

  // Quantity already returned to / pending return with Stores, per issue reservation
  const reservationIds = lines.map(l => l.material_issue_id).filter((v): v is string => !!v)
  const returned = new Map<string, number>()
  if (reservationIds.length > 0) {
    const { data: returns, error: returnsErr } = await service
      .from('inventory_material_returns')
      .select('issue_id, quantity, status')
      .in('issue_id', reservationIds)
    if (returnsErr) return { ...base, error: `Saved returns could not be read: ${returnsErr.message}` }
    for (const r of returns ?? []) {
      if (r.status === 'Accepted' || r.status === 'Submitted' || r.status === 'Sent Back for Correction') {
        returned.set(r.issue_id, (returned.get(r.issue_id) ?? 0) + num(r.quantity))
      }
    }
  }

  // Lines already dispatched on another sent (non-cancelled) Job Order
  const lineIds = lines.map(l => l.id as string)
  const { data: linked, error: linkedErr } = await service
    .from('job_order_materials')
    .select('stores_issue_line_id, job_order_id')
    .in('stores_issue_line_id', lineIds)
  if (linkedErr) {
    return { ...base, error: 'Material links could not be read (run database script 180_job_order_section5_6_vendor_material.sql).' }
  }
  const dispatchedBy = new Map<string, string>()
  const otherJoIds = Array.from(new Set((linked ?? [])
    .map((m: any) => m.job_order_id as string)
    .filter((jid: string) => jid && jid !== input.excludeJoId)))
  if (otherJoIds.length > 0) {
    const { data: others } = await service
      .from('job_orders')
      .select('id, jo_number, sent_date, status')
      .in('id', otherJoIds)
    const sent = new Map<string, string>()
    for (const o of others ?? []) {
      if (o.sent_date && String(o.status ?? '').trim().toLowerCase() !== 'cancelled') {
        sent.set(o.id, o.jo_number ?? 'another Job Order')
      }
    }
    for (const m of linked ?? []) {
      const jn = sent.get(m.job_order_id)
      if (jn) dispatchedBy.set(m.stores_issue_line_id, jn)
    }
  }

  const chosen = new Set(input.chosenLineIds ?? [])
  const rows: JoMaterialSourceRow[] = []
  const choices: ReplacementChoiceGroup[] = []
  const missing: ReturnType<typeof toMissing>[] = []
  let issueDate: string | null = null

  for (const rl of requested) {
    const cands = lines.filter(l => l.inventory_item_id === rl.inventory_item_id)
    if (cands.length === 0) { missing.push(toMissing(rl)); continue }

    const asRow = (l: Record<string, any>): JoMaterialSourceRow => {
      const issued = num(l.issued_qty)
      const back = l.material_issue_id ? (returned.get(l.material_issue_id) ?? 0) : 0
      let reason: string | null = null
      if (dispatchedBy.has(l.id)) {
        reason = `Already dispatched on ${dispatchedBy.get(l.id)}.`
      } else if (back > 0) {
        reason = `${round3(back)} ${l.uom ?? ''} of this issue has been returned to Stores or is pending return.`.replace(/\s+\./, '.')
      } else if (String(l.uom ?? '').trim().toLowerCase() !== String(rl.uom ?? '').trim().toLowerCase()) {
        reason = `Issued in ${l.uom ?? 'a different UOM'} but ${rl.uom} was requested.`
      } else if (round3(issued) < round3(num(rl.qty))) {
        reason = `Issued quantity ${round3(issued)} ${l.uom ?? ''} is below the requested ${round3(num(rl.qty))}.`.replace(/\s+\./, '.')
      }
      const d = l.additional_issue_date ?? null
      if (d && (!issueDate || d > issueDate)) issueDate = d
      return {
        stores_issue_id: l.issue_id as string,
        stores_issue_line_id: l.id as string,
        material_issue_id: l.material_issue_id ?? null,
        stock_source_id: l.stock_source_id ?? null,
        grn_id: l.grn_id ?? null,
        grn_number: l.grn_number ?? null,
        grn_line_item_id: l.grn_line_item_id ?? null,
        heat_source_id: l.heat_source_id ?? null,
        testing_entry_id: l.testing_entry_id ?? null,
        inventory_item_id: l.inventory_item_id ?? null,
        material_code: l.item_code ?? null,
        description: l.item_name ?? null,
        heat_batch_no: l.heat_no ?? null,
        qty: issued,
        uom: l.uom ?? null,
        issue_date: d,
        unavailable_reason: reason,
      }
    }
    const candRows = cands.map(asRow)
    const eligible = candRows.filter(r => !r.unavailable_reason)
    if (eligible.length === 1) {
      rows.push(eligible[0])
    } else if (eligible.length > 1) {
      const pick = eligible.find(r => chosen.has(r.stores_issue_line_id))
      if (pick) rows.push(pick)
      choices.push({ inventory_item_id: rl.inventory_item_id ?? null, material_code: rl.item_code ?? null, options: eligible })
    } else {
      // Nothing usable: show it, clearly unavailable, so the Draft can still be saved
      rows.push(candRows[0])
    }
  }

  const unresolved = choices.some(g => !g.options.some(o => rows.some(r => r.stores_issue_line_id === o.stores_issue_line_id)))
  return {
    ...base,
    rows,
    missing,
    choices,
    unresolved_choices: unresolved,
    issue_date: issueDate,
  }
}

/** Reason Release & Send must be blocked for a replacement JO's material, or null when it can go. */
export function replacementReleaseBlockMessage(src: ReplacementMaterialSource | null): string | null {
  if (!src) return 'Release blocked: the replacement material could not be determined.'
  if (src.error) return `Release blocked: ${src.error}`
  if (src.waiting_reason) return `Release blocked: ${src.waiting_reason}`
  if (src.missing.length > 0) {
    const names = src.missing.map(m => m.item_code || m.item_name || 'unnamed material').join(', ')
    return `Release blocked: Stores has not issued the new replacement material (${names}).`
  }
  if (src.unresolved_choices) {
    return 'Release blocked: several new Stores issues are eligible for a material. Choose the issue to use, then save the Draft.'
  }
  const unavailable = src.rows.filter(r => r.unavailable_reason)
  if (unavailable.length > 0) {
    return `Release blocked: ${unavailable.map(r => `${r.material_code ?? 'Material'} - ${r.unavailable_reason}`).join(' ')}`
  }
  if (src.rows.length === 0) return 'Release blocked: no replacement material has been issued by Stores yet.'
  return null
}

/** Columns of job_orders that record which rejected receipt line a replacement JO is for. */
export function replacementHeaderFields(need: ReplacementNeed) {
  return {
    replacement_grn_line_item_id: need.grn_line_item_id,
    replacement_grn_id: need.grn_id,
    replacement_grn_number: need.grn_number,
    replacement_jo_number: need.source_jo_number,
    replacement_source_qty: need.non_reusable_qty,
  }
}
