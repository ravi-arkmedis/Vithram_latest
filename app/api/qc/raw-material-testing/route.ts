import { NextResponse } from 'next/server'
import { RMT_SETUP_HINT, summariseHeats, type HeatProgress, type TestingLineSummary } from '@/lib/qc/raw-material-testing'
import {
  canEditRawMaterialTesting,
  getServiceClient,
  getSessionUser,
  isMissingObject,
  isRawMaterialTypeName,
  loadHeatProgress,
} from '@/lib/qc/raw-material-testing-server'

const round3 = (n: unknown) => Math.round((Number(n) || 0) * 1000) / 1000
const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null))

/** Received, QC-required Raw Material lines of submitted GRNs, with how much of each is identified into rods. */
export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()

  // Probe the new table first so a missing setup script is reported clearly instead of as an empty list.
  const probe = await service.from('raw_material_testing_entries').select('id').limit(1)
  if (probe.error) {
    if (isMissingObject(probe.error)) {
      return NextResponse.json({ setup_required: true, setup_hint: RMT_SETUP_HINT, lines: [], can_edit: false })
    }
    return NextResponse.json({ error: probe.error.message }, { status: 500 })
  }

  const { data: lines, error: linesError } = await service
    .from('grn_line_items')
    .select('*')
    .eq('qc_required', true)
    .gt('received_qty', 0)
    .order('created_at', { ascending: false })
    .limit(500)
  if (linesError) return NextResponse.json({ error: linesError.message }, { status: 500 })
  if (!lines || lines.length === 0) {
    return NextResponse.json({ lines: [], can_edit: await canEditRawMaterialTesting(service, user.id) })
  }

  const grnIds = [...new Set(lines.map(l => l.grn_id).filter(Boolean))]
  const grns = new Map<string, Record<string, any>>()
  for (let i = 0; i < grnIds.length; i += 100) {
    const { data } = await service.from('grn').select('*').in('id', grnIds.slice(i, i + 100))
    for (const g of data ?? []) grns.set(g.id, g)
  }

  const codes = [...new Set(lines.map(l => String(l.item_code ?? '').trim()).filter(Boolean))]
  const rawMaterialCodes = new Set<string>()
  for (let i = 0; i < codes.length; i += 100) {
    const { data } = await service
      .from('inventory_items')
      .select('item_code, inventory_item_types ( name )')
      .in('item_code', codes.slice(i, i + 100))
    for (const it of data ?? []) {
      if (isRawMaterialTypeName(one<any>(it.inventory_item_types)?.name)) {
        rawMaterialCodes.add(String(it.item_code).trim().toLowerCase())
      }
    }
  }

  const eligible = lines.filter(l => {
    const grn = grns.get(l.grn_id)
    const status = String(grn?.status ?? '').toLowerCase()
    return !!grn && status !== 'draft' && status !== 'cancelled' && rawMaterialCodes.has(String(l.item_code ?? '').trim().toLowerCase())
  })

  const progress = new Map<string, { count: number; qty: number }>()
  const allEntries: { id: string; grn_line_item_id: string; tests_requested: string | null; heat_no: string | null }[] = []
  const lineIds = eligible.map(l => l.id as string)
  for (let i = 0; i < lineIds.length; i += 100) {
    // '*' so the list still loads before script 162 adds tests_requested.
    const { data, error: entriesError } = await service
      .from('raw_material_testing_entries')
      .select('*')
      .in('grn_line_item_id', lineIds.slice(i, i + 100))
    if (entriesError) return NextResponse.json({ error: entriesError.message }, { status: 500 })
    for (const r of data ?? []) {
      const p = progress.get(r.grn_line_item_id) ?? { count: 0, qty: 0 }
      p.count += 1
      p.qty += Number(r.material_qty) || 0
      progress.set(r.grn_line_item_id, p)
      allEntries.push({ id: r.id, grn_line_item_id: r.grn_line_item_id, tests_requested: r.tests_requested ?? null, heat_no: r.heat_no ?? null })
    }
  }

  let heatProgress: Awaited<ReturnType<typeof loadHeatProgress>>
  try {
    heatProgress = await loadHeatProgress(service, allEntries)
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Unable to load heat progress.' }, { status: 500 })
  }
  const heatNumbersByLine = new Map<string, string[]>()
  for (const e of allEntries) {
    if (!e.heat_no) continue
    const list = heatNumbersByLine.get(e.grn_line_item_id) ?? []
    list.push(e.heat_no)
    heatNumbersByLine.set(e.grn_line_item_id, list)
  }
  const heatsByLine = new Map<string, HeatProgress[]>()
  for (const e of allEntries) {
    const hp = heatProgress.get(e.id)
    if (!hp) continue
    const list = heatsByLine.get(e.grn_line_item_id) ?? []
    list.push(hp)
    heatsByLine.set(e.grn_line_item_id, list)
  }

  const result: TestingLineSummary[] = eligible.map(l => {
    const grn = grns.get(l.grn_id) ?? {}
    const p = progress.get(l.id) ?? { count: 0, qty: 0 }
    return {
      line_id: l.id,
      grn_id: l.grn_id,
      grn_number: grn.grn_number ?? null,
      receipt_date: grn.grn_date ?? null,
      supplier_name: grn.supplier_name ?? null,
      item_code: l.item_code ?? null,
      item_name: l.item_name ?? null,
      uom: l.uom ?? null,
      received_qty: round3(l.received_qty),
      rod_count: p.count,
      recorded_qty: round3(p.qty),
      heat_summary: summariseHeats(heatsByLine.get(l.id) ?? []),
      heat_numbers: heatNumbersByLine.get(l.id) ?? [],
    }
  })

  return NextResponse.json({ lines: result, can_edit: await canEditRawMaterialTesting(service, user.id) })
}
