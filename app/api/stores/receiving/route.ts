import { NextResponse } from 'next/server'
import { requireStoresAccess } from '@/lib/stores/access'
import { getServiceClient, getSessionUser, isMissingObject } from '@/lib/qc/raw-material-testing-server'

const SETUP_HINT =
  'Raw Material Receiving needs database scripts 159, 161, 162 and 163 to be run first (heat sources, testing records and Quality decisions).'

const round3 = (n: unknown) => Math.round((Number(n) || 0) * 1000) / 1000
const chunk = <T,>(list: T[], size = 100) => {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

const istDate = (iso: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))

class SourceError extends Error {
  setup: boolean
  constructor(message: string, setup = false) {
    super(message)
    this.setup = setup
  }
}

/** Throws when a query fails; a missing table/function is reported as a setup problem, never as an empty result. */
function check<T>(res: { data: T | null; error: { code?: string; message: string } | null }, what: string): T {
  if (res.error) {
    if (isMissingObject(res.error)) throw new SourceError(`${SETUP_HINT} (${what} is not available.)`, true)
    throw new SourceError(res.error.message)
  }
  return (res.data ?? ([] as unknown)) as T
}

/**
 * GET /api/stores/receiving
 * Read-only. One row per externally tested heat whose Quality decision is currently effective (Approved or Rejected).
 * Heats still awaiting testing, reports or a decision are not listed. Each row keeps its original GRN material line.
 * Nothing is received, returned, reserved or issued here, and no testing record is created.
 */
export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const denied = await requireStoresAccess(service, user.id)
  if (denied) return denied

  try {
    const heats = check(
      await service
        .from('grn_line_heat_sources')
        .select('*')
        .not('testing_entry_id', 'is', null)
        .in('qc_status', ['Approved', 'Rejected'])
        .order('created_at', { ascending: false })
        .limit(1000),
      'the heat source table',
    ) as Record<string, any>[]

    if (heats.length === 0) return NextResponse.json({ rows: [] })

    const lineIds = [...new Set(heats.map(h => h.grn_line_item_id as string))]
    const entryIds = heats.map(h => h.testing_entry_id as string)
    const heatIds = heats.map(h => h.id as string)

    const lines = new Map<string, Record<string, any>>()
    for (const ids of chunk(lineIds)) {
      for (const l of check(await service.from('grn_line_items').select('*').in('id', ids), 'GRN lines') as Record<string, any>[]) {
        lines.set(l.id, l)
      }
    }

    const grnIds = [...new Set([...lines.values()].map(l => l.grn_id as string).filter(Boolean))]
    const grns = new Map<string, Record<string, any>>()
    for (const ids of chunk(grnIds)) {
      for (const g of check(await service.from('grn').select('*').in('id', ids), 'GRNs') as Record<string, any>[]) grns.set(g.id, g)
    }

    const decisions = new Map<string, Record<string, any>>()
    const entries = new Map<string, Record<string, any>>()
    const reportLinks = new Map<string, Record<string, any>[]>()
    const reports = new Map<string, Record<string, any>>()
    for (const ids of chunk(entryIds)) {
      for (const d of check(await service.from('rmt_heat_decisions').select('*').in('entry_id', ids), 'the Quality decision table') as Record<string, any>[]) {
        decisions.set(d.entry_id, d)
      }
      for (const e of check(await service.from('raw_material_testing_entries').select('*').in('id', ids), 'testing entries') as Record<string, any>[]) {
        entries.set(e.id, e)
      }
      for (const r of check(await service.from('rmt_report_heats').select('*').in('entry_id', ids), 'report links') as Record<string, any>[]) {
        const list = reportLinks.get(r.entry_id) ?? []
        list.push(r)
        reportLinks.set(r.entry_id, list)
      }
    }
    const reportIds = [...new Set([...reportLinks.values()].flat().map(r => r.report_id as string))]
    for (const ids of chunk(reportIds)) {
      for (const r of check(await service.from('rmt_reports').select('*').in('id', ids), 'laboratory reports') as Record<string, any>[]) {
        reports.set(r.id, r)
      }
    }

    const sendings = new Map<string, Record<string, any>>()
    for (const ids of chunk(lineIds)) {
      for (const s of check(await service.from('rmt_sendings').select('*').in('grn_line_item_id', ids), 'sample sendings') as Record<string, any>[]) {
        sendings.set(s.grn_line_item_id, s)
      }
    }

    const received = new Map<string, Record<string, any>>()
    for (const ids of chunk(heatIds)) {
      for (const s of check(await service.from('inventory_stock_sources').select('*').in('heat_source_id', ids), 'stock receipt sources') as Record<string, any>[]) {
        received.set(s.heat_source_id, s)
      }
    }

    // Physical supplier return: the hook from script 164 (no return record exists yet, so it reports false).
    // A missing hook means script 164 has not been run, in which case no supplier return can have been recorded either.
    const returned = new Map<string, boolean>()
    const rejected = heats.filter(h => h.qc_status === 'Rejected')
    for (const group of chunk(rejected, 20)) {
      const results = await Promise.all(
        group.map(async h => {
          const res = await service.rpc('rmt_heat_supplier_returned', { p_heat_source_id: h.id })
          if (res.error && !isMissingObject(res.error)) throw new SourceError(res.error.message)
          return [h.id as string, res.error ? false : res.data === true] as const
        }),
      )
      for (const [id, flag] of results) returned.set(id, flag)
    }

    // Saved return details (script 166). If the table is not there yet, no return can have been recorded, so the list still loads.
    const returnRecords = new Map<string, Record<string, any>>()
    for (const group of chunk(rejected.map(h => h.id as string))) {
      const res = await service.from('stores_supplier_returns').select('*').in('heat_source_id', group)
      if (res.error) {
        if (isMissingObject(res.error)) break
        throw new SourceError(res.error.message)
      }
      for (const r of (res.data ?? []) as Record<string, any>[]) returnRecords.set(r.heat_source_id, r)
    }

    const rows = heats
      .map(h => {
        const line = lines.get(h.grn_line_item_id)
        const grn = line ? grns.get(line.grn_id) : undefined
        if (!line || !grn) return null
        const status = String(grn.status ?? '').toLowerCase()
        if (status === 'draft' || status === 'cancelled') return null

        const decision = decisions.get(h.testing_entry_id)
        // An effective decision needs its Quality record; a heat flagged Approved/Rejected without one is not trusted.
        if (!decision || decision.decision !== h.qc_status) return null

        const entry = entries.get(h.testing_entry_id)
        const sending = sendings.get(h.grn_line_item_id)
        const source = received.get(h.id)
        const materialQty = round3(h.material_qty)
        const receivedQty = round3(h.stock_received_qty)

        let action: 'receive_into_stock' | 'record_supplier_return' | null = null
        let state: 'awaiting_action' | 'received' | 'returned'
        if (h.qc_status === 'Approved') {
          state = receivedQty >= materialQty ? 'received' : 'awaiting_action'
          action = state === 'awaiting_action' ? 'receive_into_stock' : null
        } else {
          state = returned.get(h.id) ? 'returned' : 'awaiting_action'
          action = state === 'awaiting_action' ? 'record_supplier_return' : null
        }

        return {
          heat_source_id: h.id as string,
          grn_line_item_id: h.grn_line_item_id as string,
          testing_entry_id: h.testing_entry_id as string,
          grn_id: line.grn_id as string,
          grn_number: grn.grn_number ?? null,
          receipt_date: grn.grn_date ?? null,
          supplier_name: grn.supplier_name ?? null,
          item_code: line.item_code ?? null,
          item_name: line.item_name ?? null,
          heat_no: h.heat_no as string,
          material_qty: materialQty,
          uom: h.uom ?? null,
          quality_decision: h.qc_status as 'Approved' | 'Rejected',
          rejection_reason: decision.rejection_reason ?? null,
          decided_by_name: decision.decided_by_name ?? null,
          decided_at: decision.decided_at ?? null,
          state,
          action,
          stock_received_qty: receivedQty,
          received_at: source?.posted_at ?? null,
          received_by_name: source?.posted_by_name ?? null,
          stock_receipt_date: source?.stock_receipt_date ?? null,
          min_receipt_date: decision.decided_at ? istDate(decision.decided_at) : null,
          max_receipt_date: istDate(new Date().toISOString()),
          min_return_date: decision.decided_at ? istDate(decision.decided_at) : null,
          max_return_date: istDate(new Date().toISOString()),
          supplier_return: (() => {
            const ret = returnRecords.get(h.id)
            if (!ret) return null
            return {
              returned_qty: round3(ret.returned_qty),
              uom: ret.uom ?? null,
              return_date: ret.return_date ?? null,
              document_reference: ret.document_reference ?? null,
              has_file: Boolean(ret.file_path),
              file_name: ret.file_name ?? null,
              recorded_at: ret.recorded_at ?? null,
  recorded_by_name: ret.recorded_by_name ?? null,
  correction_version: Number(ret.correction_version ?? 0),
  last_corrected_at: ret.last_corrected_at ?? null,
  last_corrected_by_name: ret.last_corrected_by_name ?? null,
  }
          })(),
          testing: {
            testing_lab: sending?.testing_lab ?? null,
            sample_sent_date: sending?.sample_sent_date ?? null,
            tests_requested: entry?.tests_requested ?? null,
            reports: (reportLinks.get(h.testing_entry_id) ?? []).map(link => {
              const r = reports.get(link.report_id)
              return {
                report_number: r?.report_number ?? null,
                report_date: r?.report_date ?? null,
                tests_covered: link.tests_covered ?? null,
              }
            }),
          },
        }
      })
      .filter((r): r is NonNullable<typeof r> => r !== null)

    return NextResponse.json({ rows })
  } catch (e) {
    if (e instanceof SourceError) {
      return NextResponse.json(
        { error: e.message, setup_required: e.setup, setup_hint: e.setup ? SETUP_HINT : undefined },
        { status: 500 },
      )
    }
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Unable to load the receiving list.' }, { status: 500 })
  }
}
