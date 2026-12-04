/**
 * Second / later-operation Job Order helpers. A later JO is built from accepted partial returns (GRN Item lines) of ONE
 * immediately previous JO. Everything here is read-only except saveLaterOpSelection, which only records the Draft's choice:
 * nothing is reserved, deducted or sent until Release & Send (database function jo_release_and_send_later_op, script 191).
 */

export const JO_LATER_OP_SETUP_HINT =
  'Later-operation Job Orders need database script 191_job_order_later_operation_sources.sql to be run first. Nothing was saved.'

const round3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000
const num = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

export interface LaterOpSourceRow {
  source_jo_id: string
  source_jo_number: string | null
  source_operation_id: string
  next_operation_id: string
  grn_id: string
  grn_number: string | null
  grn_line_item_id: string
  component_code: string | null
  component_name: string | null
  uom: string | null
  qc_required: boolean | null
  output_qty: number
  used_qty: number
  available_qty: number
}

export interface LaterOpSelectionInput {
  grn_line_item_id: string
  qty: number
}

export interface LaterOpResolved {
  sourceJoId: string
  sourceJoNumber: string | null
  nextOperationId: string
  totalQty: number
  rows: (LaterOpSourceRow & { qty: number })[]
}

function setupMissing(error: any): boolean {
  const msg = String(error?.message ?? '')
  return error?.code === '42883' || error?.code === 'PGRST202' || /jo_later_op_sources|does not exist|schema cache/i.test(msg)
}

/** Every return of the Work Order that has a next operation, with its output / used / available quantity. */
export async function getLaterOpSources(
  service: any,
  workOrderId: string,
  excludeJoId?: string | null,
): Promise<{ rows: LaterOpSourceRow[]; error: string | null; setupMissing: boolean }> {
  const { data, error } = await service.rpc('jo_later_op_sources', {
    p_work_order_id: workOrderId,
    p_exclude_jo_id: excludeJoId ?? null,
  })
  if (error) {
    if (setupMissing(error)) return { rows: [], error: JO_LATER_OP_SETUP_HINT, setupMissing: true }
    return { rows: [], error: `Eligible returns could not be read: ${error.message}`, setupMissing: false }
  }
  const rows: LaterOpSourceRow[] = (data ?? []).map((r: any) => ({
    source_jo_id: r.source_jo_id,
    source_jo_number: r.source_jo_number ?? null,
    source_operation_id: r.source_operation_id,
    next_operation_id: r.next_operation_id,
    grn_id: r.grn_id,
    grn_number: r.grn_number ?? null,
    grn_line_item_id: r.grn_line_item_id,
    component_code: r.component_code ?? null,
    component_name: r.component_name ?? null,
    uom: r.uom ?? null,
    qc_required: typeof r.qc_required === 'boolean' ? r.qc_required : null,
    output_qty: num(r.output_qty),
    used_qty: num(r.used_qty),
    available_qty: num(r.available_qty),
  }))
  return { rows, error: null, setupMissing: false }
}

/**
 * Validates the chosen returns against the current availability: same Work Order, one previous JO, one next
 * operation, quantity within what is still available. Returns the exact rows to save, or an error and nothing else.
 */
export async function resolveLaterOpSelection(
  service: any,
  input: {
    workOrderId: string
    selections: LaterOpSelectionInput[]
    excludeJoId?: string | null
    componentCode?: string | null
  },
): Promise<{ ok: true; resolved: LaterOpResolved } | { ok: false; error: string; status: number }> {
  const picked = (input.selections ?? [])
    .map(s => ({ grn_line_item_id: String(s?.grn_line_item_id ?? ''), qty: round3(num(s?.qty)) }))
    .filter(s => s.grn_line_item_id && s.qty > 0)
  if (picked.length === 0) {
    return { ok: false, error: 'Enter a Qty to Send for at least one accepted return.', status: 400 }
  }
  if (new Set(picked.map(p => p.grn_line_item_id)).size !== picked.length) {
    return { ok: false, error: 'The same return was selected more than once.', status: 400 }
  }

  const available = await getLaterOpSources(service, input.workOrderId, input.excludeJoId ?? null)
  if (available.error) return { ok: false, error: available.error, status: available.setupMissing ? 500 : 409 }

  const byLine = new Map(available.rows.map(r => [r.grn_line_item_id, r]))
  const rows: (LaterOpSourceRow & { qty: number })[] = []
  for (const p of picked) {
    const src = byLine.get(p.grn_line_item_id)
    if (!src) {
      return { ok: false, error: 'A selected return is no longer an eligible source for this Work Order. Reload and choose again.', status: 409 }
    }
    if (input.componentCode && src.component_code && src.component_code !== input.componentCode) {
      return { ok: false, error: `Return GRN ${src.grn_number ?? ''} is for a different component.`, status: 409 }
    }
    if (p.qty > src.available_qty + 0.0005) {
      return {
        ok: false,
        error: `Return GRN ${src.grn_number ?? ''} has only ${src.available_qty} ${src.uom ?? ''} available (you entered ${p.qty}). `
          + 'The quantity changed after QC or another Job Order was sent. Adjust the Qty to Send.',
        status: 409,
      }
    }
    rows.push({ ...src, qty: p.qty })
  }
  if (new Set(rows.map(r => r.source_jo_id)).size > 1) {
    return { ok: false, error: 'Take pieces from one previous Job Order only. The selected returns come from more than one.', status: 400 }
  }
  const first = rows[0]
  return {
    ok: true,
    resolved: {
      sourceJoId: first.source_jo_id,
      sourceJoNumber: first.source_jo_number,
      nextOperationId: first.next_operation_id,
      totalQty: round3(rows.reduce((s, r) => s + r.qty, 0)),
      rows,
    },
  }
}

/**
 * Records a Draft's chosen returns and its read-only processed-part rows. Reserves, deducts and sends nothing.
 * Each part row keeps the real heat / material link of the previous JO's own rows when it is unambiguous, and
 * never invents a heat; no Stores issue link is copied, so the first JO's raw material is never issued again.
 */
export async function saveLaterOpSelection(
  service: any,
  input: { joId: string; inventoryItemId: string | null; resolved: LaterOpResolved },
): Promise<string | null> {
  const { joId, resolved } = input

  const { data: prevMats } = await service
    .from('job_order_materials')
    .select('heat_batch_no, heat_source_id, testing_entry_id, grn_id, grn_number')
    .eq('job_order_id', resolved.sourceJoId)
  const mats: any[] = prevMats ?? []
  const heats = Array.from(new Set(mats.map(m => String(m.heat_batch_no ?? '').trim()).filter(Boolean)))
  const heatBatchNo = heats.length > 0 ? heats.join(', ') : null
  const single = mats.length === 1 ? mats[0] : null

  const { error: delSrcErr } = await service.from('job_order_return_sources').delete().eq('job_order_id', joId)
  if (delSrcErr) return /job_order_return_sources/i.test(delSrcErr.message) ? JO_LATER_OP_SETUP_HINT : delSrcErr.message
  const { error: srcErr } = await service.from('job_order_return_sources').insert(
    resolved.rows.map(r => ({
      job_order_id: joId,
      source_job_order_id: r.source_jo_id,
      source_grn_id: r.grn_id,
      source_grn_line_item_id: r.grn_line_item_id,
      source_grn_number: r.grn_number,
      qty: r.qty,
      uom: r.uom,
    })),
  )
  if (srcErr) return srcErr.message

  await service.from('job_order_materials').delete().eq('job_order_id', joId)
  const { error: matErr } = await service.from('job_order_materials').insert(
    resolved.rows.map(r => ({
      job_order_id: joId,
      inventory_item_id: input.inventoryItemId,
      material_code: r.component_code,
      description: r.component_name,
      heat_batch_no: heatBatchNo,
      qty: r.qty,
      uom: r.uom,
      issue_date: null,
      condition: 'Good',
      grn_id: single?.grn_id ?? null,
      grn_number: single?.grn_number ?? null,
      heat_source_id: single?.heat_source_id ?? null,
      testing_entry_id: single?.testing_entry_id ?? null,
      source_job_order_id: r.source_jo_id,
      source_jo_number: r.source_jo_number,
      return_grn_id: r.grn_id,
      return_grn_number: r.grn_number,
    })),
  )
  return matErr ? `Job Order saved, but its processed-part rows could not be saved: ${matErr.message}` : null
}

/** The saved choice of a later Draft/sent JO, with the quantity still available now (this JO excluded). */
export async function getSavedLaterOp(
  service: any,
  jo: { id: string; work_order_id: string | null; status: string | null },
): Promise<null | {
  source_jo_id: string
  source_jo_number: string | null
  rows: {
    grn_line_item_id: string
    grn_number: string | null
    qty: number
    uom: string | null
    available_qty: number | null
    still_valid: boolean
  }[]
  stale: boolean
}> {
  const { data, error } = await service
    .from('job_order_return_sources')
    .select('source_job_order_id, source_grn_line_item_id, source_grn_number, qty, uom')
    .eq('job_order_id', jo.id)
  if (error || !data || data.length === 0) return null

  const isDraft = String(jo.status ?? 'Draft').trim().toLowerCase() === 'draft'
  let current = new Map<string, LaterOpSourceRow>()
  if (isDraft && jo.work_order_id) {
    const live = await getLaterOpSources(service, jo.work_order_id, jo.id)
    current = new Map(live.rows.map(r => [r.grn_line_item_id, r]))
  }
  const sourceJoId = String(data[0].source_job_order_id)
  const { data: srcJo } = await service.from('job_orders').select('jo_number').eq('id', sourceJoId).maybeSingle()
  const rows = data.map((r: any) => {
    const live = current.get(r.source_grn_line_item_id)
    const available = isDraft ? (live ? live.available_qty : 0) : null
    return {
      grn_line_item_id: r.source_grn_line_item_id as string,
      grn_number: (r.source_grn_number ?? null) as string | null,
      qty: num(r.qty),
      uom: (r.uom ?? null) as string | null,
      available_qty: available,
      still_valid: !isDraft || (Boolean(live) && num(r.qty) <= (available ?? 0) + 0.0005),
    }
  })
  return {
    source_jo_id: sourceJoId,
    source_jo_number: srcJo?.jo_number ?? null,
    rows,
    stale: isDraft && rows.some((r: { still_valid: boolean }) => !r.still_valid),
  }
}
