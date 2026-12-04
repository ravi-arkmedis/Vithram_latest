import type { SupabaseClient } from '@supabase/supabase-js'
import { loadJoSourceForGrn } from '@/lib/grn-jo-receipts'

export type JoQcState = 'na' | 'pending' | 'done' | 'missing'

/** Read-only QC and output progress of one saved GRN Item line of a Job Order receipt. */
export interface JoLineProgress {
  line_id: string
  qc_state: JoQcState
  received_qty: number
  accepted_qty: number | null
  rejected_qty: number | null
  pending_qc_qty: number | null
  rework_qty: number | null
  non_reusable_qty: number | null
  /** QC-classified rework of this exact line that is not yet allocated to a recorded rework sending. */
  rework_pending_qty: number | null
  /** Accepted qty (QC required) or received qty (QC not required). Null when it cannot be determined. */
  output_qty: number | null
  next_used_qty: number | null
  ready_next_qty: number | null
}

/** An outgoing rework (RW) sending that actually drew quantity from this receipt. */
export interface ReworkSendingLink {
  sending_id: string
  rework_reference: string
  jo_id: string
  jo_number: string
  qty_from_receipt: number
}

export interface JoProgress {
  resolved: boolean
  reasons: string[]
  output_mode: 'NEXT_PROCESS' | 'FINAL' | null
  operation: string | null
  next_operation: string | null
  lines: JoLineProgress[]
  rework_sendings: ReworkSendingLink[]
  /** Rework already marked as sent on the lines, for which no sending reference could be found. */
  rework_sent_unlinked_qty: number
}

const num = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}
const hasNum = (v: unknown) => v !== undefined && v !== null && String(v).trim() !== '' && Number.isFinite(Number(v))
const round3 = (n: number) => Number(n.toFixed(3))

interface DestinationInfo {
  destination?: string | null
  reason?: string | null
}

/**
 * Resolves the output stage of a saved Job Order receipt and its read-only QC / readiness values.
 * Stage comes from: sending -> Job Order -> exact Work Order operation -> saved Work Order route.
 * Nothing is guessed: any gap is returned as a reason and the dependent quantities stay null.
 * This function only reads; it never writes or consumes anything.
 */
export async function loadJoProgress(
  service: SupabaseClient,
  grn: Record<string, any>,
  lines: Record<string, any>[],
  dest: DestinationInfo | null,
): Promise<JoProgress> {
  const reasons: string[] = []
  let outputMode: JoProgress['output_mode'] = null
  let operation: string | null = null
  let nextOperation: string | null = null
  let woId: string | null = null
  let opId: string | null = null
  let nextOpId: string | null = null

  const source = await loadJoSourceForGrn(service, grn)
  if (!source) {
    reasons.push('No sending could be found for this receipt, so its Work Order operation cannot be resolved.')
  } else if (source.context.link_error) {
    reasons.push(source.context.link_error)
  } else {
    woId = source.context.wo_id
    const { data: entry, error } = await service
      .from('job_order_send_entries')
      .select('work_order_operation_id')
      .eq('id', source.context.sending_id)
      .maybeSingle()
    if (error) throw new Error(error.message)
    opId = entry?.work_order_operation_id ?? null
    if (!woId || !opId) reasons.push('The sending is not linked to an exact Work Order operation.')
  }

  if (woId && opId) {
    const { data: ops, error } = await service
      .from('work_order_routing_operations')
      .select('id, seq_no, operation_code, operation_name')
      .eq('work_order_id', woId)
      .order('seq_no', { ascending: true })
    if (error) throw new Error(error.message)
    const route = (ops ?? []) as any[]
    const cur = route.find((o) => o.id === opId)
    if (!cur) {
      reasons.push('The Work Order operation of this receipt could not be found in the saved route.')
    } else {
      operation = `${cur.operation_code} - ${cur.operation_name}`
      const next = route.find((o) => Number(o.seq_no) > Number(cur.seq_no))
      outputMode = next ? 'NEXT_PROCESS' : 'FINAL'
      nextOperation = next ? `${next.operation_code} - ${next.operation_name}` : null
      nextOpId = next?.id ?? null
    }
  }

  if (outputMode === 'FINAL' && dest?.destination && dest.destination !== 'STORES') {
    reasons.push(dest.reason ?? 'The Stores destination of this return could not be confirmed.')
  }

  // Intermediate output already used by next-operation sendings, allocated oldest receipt first.
  const usedByLine = new Map<string, number>()
  let allocationKnown = outputMode === 'NEXT_PROCESS' && reasons.length === 0
  if (allocationKnown && woId && opId && nextOpId) {
    const [{ data: sameOpJos, error: e1 }, { data: nextJos, error: e2 }] = await Promise.all([
      service.from('job_orders').select('id').eq('work_order_id', woId).eq('work_order_operation_id', opId),
      service.from('job_orders').select('id').eq('work_order_id', woId).eq('work_order_operation_id', nextOpId),
    ])
    if (e1) throw new Error(e1.message)
    if (e2) throw new Error(e2.message)

    let sentToNext = 0
    const nextIds = (nextJos ?? []).map((j: any) => j.id)
    if (nextIds.length > 0) {
      const { data: sends, error } = await service
        .from('job_order_send_entries')
        .select('qty')
        .eq('status', 'Active')
        .in('job_order_id', nextIds)
      if (error) throw new Error(error.message)
      sentToNext = (sends ?? []).reduce((s: number, e: any) => s + num(e.qty), 0)
    }

    const sameIds = (sameOpJos ?? []).map((j: any) => j.id)
    const peerGrns: any[] = []
    if (sameIds.length > 0) {
      const { data, error } = await service
        .from('grn')
        .select('id, created_at')
        .eq('source_type', 'JO')
        .neq('status', 'Draft')
        .in('source_id', sameIds)
      if (error) throw new Error(error.message)
      peerGrns.push(...(data ?? []))
    }
    const grnById = new Map(peerGrns.map((g) => [g.id, g]))
    const peerLines: any[] = []
    if (peerGrns.length > 0) {
      const { data, error } = await service
        .from('grn_line_items')
        .select('id, grn_id, created_at, qc_required, accepted_qty, received_qty')
        .in('grn_id', peerGrns.map((g) => g.id))
      if (error) throw new Error(error.message)
      peerLines.push(...(data ?? []))
    }

    if (peerLines.some((l) => typeof l.qc_required !== 'boolean')) {
      allocationKnown = false
      reasons.push('QC Required is not set for an earlier receipt of this operation, so the quantity used by the next operation cannot be allocated.')
    } else {
      const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
      peerLines.sort((a, b) => {
        const ga = grnById.get(a.grn_id)
        const gb = grnById.get(b.grn_id)
        return (
          cmp(String(ga?.created_at ?? ''), String(gb?.created_at ?? '')) ||
          cmp(String(a.grn_id), String(b.grn_id)) ||
          cmp(String(a.created_at ?? ''), String(b.created_at ?? '')) ||
          cmp(String(a.id), String(b.id))
        )
      })
      let before = 0
      for (const pl of peerLines) {
        const out = pl.qc_required ? num(pl.accepted_qty) : num(pl.received_qty)
        usedByLine.set(pl.id, round3(Math.min(out, Math.max(0, sentToNext - before))))
        before += out
      }
    }
  }

  const resolved = reasons.length === 0
  const progressLines: JoLineProgress[] = lines
    .filter((l) => l.id)
    .map((l) => {
      const qc = typeof l.qc_required === 'boolean' ? l.qc_required : null
      const received = num(l.received_qty)
      const qcState: JoQcState =
        qc === false ? 'na' : qc === true ? (String(l.inspection_status ?? 'Pending') === 'Pending' ? 'pending' : 'done') : 'missing'

      const accepted = qc === true ? num(l.accepted_qty) : null
      const rejected = qc === true ? num(l.rejected_qty) : null
      const rework = qc === true && hasNum(l.rework_qty) ? num(l.rework_qty) : null
      const nonReusable = qc === true && hasNum(l.non_reusable_qty) ? num(l.non_reusable_qty) : null
      const reworkPending =
        rework !== null && hasNum(l.rework_sent_qty) ? Math.max(0, round3(rework - num(l.rework_sent_qty))) : null
      const output = qc === true ? accepted : qc === false ? received : null

      let nextUsed: number | null = null
      let readyNext: number | null = null
      if (outputMode === 'NEXT_PROCESS' && resolved && allocationKnown && output !== null && usedByLine.has(l.id)) {
        nextUsed = usedByLine.get(l.id) ?? 0
        readyNext = Math.max(0, round3(output - nextUsed))
      }

      return {
        line_id: l.id as string,
        qc_state: qcState,
        received_qty: received,
        accepted_qty: accepted,
        rejected_qty: rejected,
        pending_qc_qty: qc === true ? Math.max(0, round3(received - (accepted ?? 0) - (rejected ?? 0))) : null,
        rework_qty: rework,
        non_reusable_qty: nonReusable,
        rework_pending_qty: reworkPending,
        output_qty: output,
        next_used_qty: nextUsed,
        ready_next_qty: readyNext,
      }
    })

  // Outgoing rework sendings are read from each saved sending's own source allocation for this GRN's Item lines.
  // Nothing is inferred from the JO number, the Rework Qty total or a matching item.
  const reworkSent = lines.reduce((s, l) => s + (hasNum(l.rework_sent_qty) ? num(l.rework_sent_qty) : 0), 0)
  const reworkSendings: ReworkSendingLink[] = []
  const lineIds = lines.map((l) => l.id).filter(Boolean) as string[]
  if (lineIds.length > 0) {
    const { data: sources, error: srcError } = await service
      .from('job_order_rework_sources')
      .select('rework_sending_id, grn_line_id, qty')
      .in('grn_line_id', lineIds)
    const missingTable = srcError && (srcError.code === '42P01' || srcError.code === 'PGRST205')
    if (srcError && !missingTable) throw new Error(srcError.message)
    const rows = (sources ?? []) as any[]
    if (rows.length > 0) {
      const sendingIds = Array.from(new Set(rows.map((r) => r.rework_sending_id)))
      const { data: sendings, error: sendError } = await service
        .from('job_order_rework_sendings')
        .select('id, rework_reference, job_order_id')
        .in('id', sendingIds)
      if (sendError) throw new Error(sendError.message)
      const jobOrderIds = Array.from(new Set((sendings ?? []).map((s: any) => s.job_order_id).filter(Boolean)))
      const { data: jos, error: joError } = jobOrderIds.length
        ? await service.from('job_orders').select('id, jo_number').in('id', jobOrderIds)
        : { data: [], error: null }
      if (joError) throw new Error(joError.message)
      const joNumber = new Map((jos ?? []).map((j: any) => [j.id, j.jo_number as string]))
      const sendingById = new Map((sendings ?? []).map((s: any) => [s.id, s]))
      const perSending = new Map<string, number>()
      for (const r of rows) perSending.set(r.rework_sending_id, (perSending.get(r.rework_sending_id) ?? 0) + num(r.qty))
      for (const [sendingId, qty] of perSending) {
        const s = sendingById.get(sendingId) as any
        if (!s) continue
        reworkSendings.push({
          sending_id: sendingId,
          rework_reference: s.rework_reference,
          jo_id: s.job_order_id,
          jo_number: joNumber.get(s.job_order_id) ?? '',
          qty_from_receipt: round3(qty),
        })
      }
      reworkSendings.sort((a, b) => a.rework_reference.localeCompare(b.rework_reference))
    }
  }
  const linkedQty = reworkSendings.reduce((s, r) => s + r.qty_from_receipt, 0)

  return {
    resolved,
    reasons,
    output_mode: outputMode,
    operation,
    next_operation: nextOperation,
    lines: progressLines,
    rework_sendings: reworkSendings,
    rework_sent_unlinked_qty: Math.max(0, round3(reworkSent - linkedQty)),
  }
}

/**
 * Server-side guard for "Receive into Stock" on a Job Order receipt.
 * Returns the reason the action must be refused, or null when it may proceed (or the GRN is not a Job Order receipt).
 */
export async function joReceiveBlockReason(service: SupabaseClient, grnId: string): Promise<string | null> {
  const { data: grn } = await service.from('grn').select('*').eq('id', grnId).maybeSingle()
  if (!grn || grn.source_type !== 'JO') return null
  try {
    const { data: lines } = await service.from('grn_line_items').select('*').eq('grn_id', grnId)
    const { data: dest, error: destError } = await service.rpc('grn_jo_destination', { p_grn_id: grnId })
    if (destError || !dest || dest.destination !== 'STORES' && dest.destination !== 'NEXT_PROCESS') {
      return 'Nothing was added. The saved Work Order operation destination cannot be verified.'
    }
    const progress = await loadJoProgress(service, grn, lines ?? [], dest)
    if (!progress.resolved) {
      return `Nothing was added. The source of this return cannot be resolved: ${progress.reasons.join(' ')}`
    }
    if (progress.output_mode === 'NEXT_PROCESS') {
      return 'Nothing was added. This return is from an intermediate operation; its accepted output goes to the next process, not into stock.'
    }
    return null
  } catch {
    return 'Nothing was added. The source of this return could not be verified right now - please try again.'
  }
}
