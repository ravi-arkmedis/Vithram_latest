import type { SupabaseClient } from '@supabase/supabase-js'

export const REWORK_SETUP_HINT =
  'Rework sending is not set up yet. Run scripts/188_job_order_rework_sendings.sql once, then try again.'

const round3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000
const num = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

export function isReworkSetupError(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false
  const msg = String(error.message ?? '').toLowerCase()
  return (
    error.code === '42P01' ||
    error.code === '42883' ||
    error.code === 'PGRST202' ||
    error.code === 'PGRST205' ||
    msg.includes('job_order_rework') ||
    msg.includes('jo_rework_')
  )
}

// Postgres RAISE EXCEPTION text arrives as error.message; show it as-is to the user.
export function reworkErrorMessage(error: { message?: string } | null | undefined) {
  return String(error?.message ?? 'Something went wrong. Nothing was saved.')
}

export type ReworkHistoryRow = {
  id: string
  rework_reference: string
  sent_date: string
  sent_qty: number
  total_received: number
  remaining_to_receive: number
  pending_qc: number
  uom: string | null
  component_code: string | null
  component_name: string | null
}

type Service = SupabaseClient<any, any, any>

// Physical return totals for sendings: created (non-Draft) GRNs only; QC never changes received quantity.
async function loadReturnLines(service: Service, joId: string, reworkIds: string[]) {
  if (reworkIds.length === 0) return { grns: [] as any[], lines: [] as any[] }
  const { data: grns } = await service
    .from('grn')
    .select('id, grn_number, grn_date, status, source_sending_id, rework_reference')
    .eq('source_type', 'JO')
    .eq('source_id', joId)
    .in('source_sending_id', reworkIds)
    .order('grn_date', { ascending: true })
  const grnList = grns ?? []
  const grnIds = grnList.map((g: any) => g.id)
  const { data: lines } = grnIds.length
    ? await service
        .from('grn_line_items')
        .select('id, grn_id, item_code, received_qty, accepted_qty, rejected_qty, rework_qty, non_reusable_qty, rework_sent_qty, qc_required, inspection_status')
        .in('grn_id', grnIds)
    : { data: [] as any[] }
  return { grns: grnList, lines: lines ?? [] }
}

function lineCountsAsPendingQc(l: any) {
  return l.qc_required === true && String(l.inspection_status ?? 'Pending') === 'Pending'
}

export async function loadReworkHistory(service: Service, jo: { id: string; component_code?: string | null; component_name?: string | null; uom?: string | null }) {
  const { data: sendings, error } = await service
    .from('job_order_rework_sendings')
    .select('*')
    .eq('job_order_id', jo.id)
    .order('rework_seq', { ascending: true })
  if (error) return { error, rows: [] as ReworkHistoryRow[] }

  const list = sendings ?? []
  const { grns, lines } = await loadReturnLines(service, jo.id, list.map((s: any) => s.id))

  const rows: ReworkHistoryRow[] = list.map((s: any) => {
    const grnIds = new Set(grns.filter((g: any) => g.source_sending_id === s.id && g.status !== 'Draft').map((g: any) => g.id))
    const mine = lines.filter((l: any) => grnIds.has(l.grn_id) && String(l.item_code ?? '').toLowerCase() === String(s.component_code ?? '').toLowerCase())
    const received = round3(mine.reduce((sum: number, l: any) => sum + num(l.received_qty), 0))
    const pendingQc = round3(mine.filter(lineCountsAsPendingQc).reduce((sum: number, l: any) => sum + num(l.received_qty), 0))
    return {
      id: s.id,
      rework_reference: s.rework_reference,
      sent_date: s.sent_date,
      sent_qty: num(s.sent_qty),
      total_received: received,
      remaining_to_receive: Math.max(0, round3(num(s.sent_qty) - received)),
      pending_qc: pendingQc,
      uom: s.uom ?? jo.uom ?? null,
      component_code: s.component_code ?? jo.component_code ?? null,
      component_name: jo.component_name ?? null,
    }
  })
  return { error: null, rows }
}

export async function loadEligibleSources(service: Service, joId: string) {
  const { data, error } = await service.rpc('jo_rework_eligible_sources', { p_jo_id: joId })
  if (error) return { error, rows: [] as any[] }
  const rows = (data ?? []).map((r: any) => ({
    grn_line_id: r.grn_line_id as string,
    grn_id: r.grn_id as string,
    grn_number: r.grn_number as string,
    grn_date: r.grn_date as string,
    rework_reference: (r.rework_reference ?? null) as string | null,
    pending_qty: num(r.pending_qty),
  }))
  return { error: null, rows }
}

// Why a new sending / amendment cannot be saved right now (the save re-checks everything again).
export function sendingBlockReason(jo: any, woStatus: string | null, sentActive: boolean) {
  const status = String(jo.status ?? '').trim().toLowerCase()
  if (status.startsWith('cancel')) return 'This Job Order is Cancelled.'
  if (!sentActive) return 'This Job Order has not been sent to the vendor yet.'
  if (!jo.work_order_id || !jo.work_order_operation_id || !jo.vendor_id || !String(jo.component_code ?? '').trim()) {
    return 'The Job Order is not fully linked to its Work Order, operation, vendor and component.'
  }
  const ws = String(woStatus ?? '').trim().toLowerCase()
  if (['draft', 'on hold', 'cancelled', 'canceled'].includes(ws)) return `The linked Work Order is ${woStatus}.`
  return null
}

export async function loadReworkContext(service: Service, joId: string) {
  const { data: jo } = await service.from('job_orders').select('*').eq('id', joId).maybeSingle()
  if (!jo) return null
  const [{ data: wo }, { data: entry }] = await Promise.all([
    jo.work_order_id
      ? service.from('work_orders').select('wo_number, status').eq('id', jo.work_order_id).maybeSingle()
      : Promise.resolve({ data: null as any }),
    service.from('job_order_send_entries').select('id').eq('job_order_id', joId).eq('status', 'Active').maybeSingle(),
  ])
  return { jo, woNumber: (wo?.wo_number ?? null) as string | null, woStatus: (wo?.status ?? null) as string | null, sentActive: Boolean(entry) }
}

export async function loadReworkDetail(service: Service, joId: string, reworkId: string) {
  const { data: rw, error } = await service
    .from('job_order_rework_sendings')
    .select('*')
    .eq('id', reworkId)
    .eq('job_order_id', joId)
    .maybeSingle()
  if (error) return { error, detail: null }
  if (!rw) return { error: null, detail: null }

  const [{ data: sources }, { data: amendments }, ret] = await Promise.all([
    service.from('job_order_rework_sources').select('*').eq('rework_sending_id', reworkId).order('created_at', { ascending: true }),
    service.from('job_order_rework_amendments').select('*').eq('rework_sending_id', reworkId).order('amendment_no', { ascending: true }),
    loadReturnLines(service, joId, [reworkId]),
  ])

  const srcList = sources ?? []
  const srcGrnIds = srcList.map((s: any) => s.grn_id)
  const { data: srcGrns } = srcGrnIds.length
    ? await service.from('grn').select('id, grn_number, grn_date, rework_reference').in('id', srcGrnIds)
    : { data: [] as any[] }
  const srcGrnById = new Map((srcGrns ?? []).map((g: any) => [g.id, g]))

  const returns = ret.grns.map((g: any) => {
    const gl = ret.lines.filter((l: any) => l.grn_id === g.id)
    const counted = g.status !== 'Draft'
    return {
      id: g.id,
      grn_number: g.grn_number,
      grn_date: g.grn_date,
      status: g.status,
      counted,
      received_qty: round3(gl.reduce((s: number, l: any) => s + num(l.received_qty), 0)),
      accepted_qty: round3(gl.reduce((s: number, l: any) => s + num(l.accepted_qty), 0)),
      rejected_qty: round3(gl.reduce((s: number, l: any) => s + num(l.rejected_qty), 0)),
      rework_qty: round3(gl.reduce((s: number, l: any) => s + num(l.rework_qty), 0)),
      non_reusable_qty: round3(gl.reduce((s: number, l: any) => s + num(l.non_reusable_qty), 0)),
      pending_qc_qty: round3(gl.filter(lineCountsAsPendingQc).reduce((s: number, l: any) => s + num(l.received_qty), 0)),
      qc_status: gl.length === 0 ? '—' : gl.every((l: any) => String(l.inspection_status ?? 'Pending') !== 'Pending') ? 'Inspected' : gl.some((l: any) => String(l.inspection_status ?? 'Pending') !== 'Pending') ? 'Partly inspected' : 'Pending',
    }
  })
  const createdReturns = returns.filter((r: any) => r.counted)
  const totalReceived = round3(createdReturns.reduce((s: number, r: any) => s + r.received_qty, 0))
  const pendingQc = round3(createdReturns.reduce((s: number, r: any) => s + r.pending_qc_qty, 0))

  return {
    error: null,
    detail: {
      id: rw.id,
      rework_reference: rw.rework_reference,
      sent_date: rw.sent_date,
      sent_qty: num(rw.sent_qty),
      uom: rw.uom ?? null,
      component_code: rw.component_code ?? null,
      amendment_count: rw.amendment_count ?? 0,
      created_at: rw.created_at,
      created_by_name: rw.created_by_name ?? null,
      total_received: totalReceived,
      remaining_to_receive: Math.max(0, round3(num(rw.sent_qty) - totalReceived)),
      pending_qc: pendingQc,
      has_created_return: createdReturns.length > 0,
      sources: srcList.map((s: any) => {
        const g: any = srcGrnById.get(s.grn_id)
        return {
          id: s.id,
          grn_id: s.grn_id,
          grn_number: g?.grn_number ?? '—',
          grn_date: g?.grn_date ?? null,
          source_reference: g?.rework_reference ?? null,
          qty: num(s.qty),
        }
      }),
      returns,
      amendments: (amendments ?? []).map((a: any) => ({
        id: a.id,
        amendment_no: a.amendment_no,
        reason: a.reason,
        previous_details: a.previous_details,
        amended_details: a.amended_details,
        amended_by_name: a.amended_by_name ?? null,
        amended_at: a.amended_at,
      })),
    },
  }
}
