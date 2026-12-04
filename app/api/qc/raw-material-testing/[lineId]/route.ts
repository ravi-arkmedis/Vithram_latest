import { NextRequest, NextResponse } from 'next/server'
import {
  RMT_SETUP_HINT,
  validateRods,
  type RodEntry,
  type RodInput,
} from '@/lib/qc/raw-material-testing'
import {
  canEditRawMaterialTesting,
  getServiceClient,
  getSessionUser,
  isMissingObject,
  isRawMaterialTypeName,
  loadHeatProgress,
  loadHistory,
} from '@/lib/qc/raw-material-testing-server'

const round3 = (n: unknown) => Math.round((Number(n) || 0) * 1000) / 1000
const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null))
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Service = ReturnType<typeof getServiceClient>

async function loadDetail(service: Service, lineId: string) {
  const { data: line, error } = await service.from('grn_line_items').select('*').eq('id', lineId).maybeSingle()
  if (error) return { error: error.message, status: 500 as const }
  if (!line) return { error: 'The selected receipt line was not found.', status: 404 as const }

  const { data: grn } = await service.from('grn').select('*').eq('id', line.grn_id).maybeSingle()
  const status = String(grn?.status ?? '').toLowerCase()
  if (!grn || status === 'draft' || status === 'cancelled') {
    return { error: 'The receipt for this line is not a submitted Goods Receipt.', status: 400 as const }
  }

  const { data: item } = await service
    .from('inventory_items')
    .select('item_code, item_name, inventory_item_types ( name )')
    .ilike('item_code', String(line.item_code ?? '').trim())
    .limit(1)
    .maybeSingle()
  const typeName = one<any>(item?.inventory_item_types)?.name ?? null
  if (line.qc_required !== true || !isRawMaterialTypeName(typeName)) {
    return { error: 'This receipt line is not a QC-required Raw Material line.', status: 400 as const }
  }

  const { data: entries, error: entriesError } = await service
    .from('raw_material_testing_entries')
    .select('*')
    .eq('grn_line_item_id', lineId)
    .order('created_at')
  if (entriesError) {
    return isMissingObject(entriesError)
      ? { error: RMT_SETUP_HINT, status: 503 as const }
      : { error: entriesError.message, status: 500 as const }
  }

  const entryIds = (entries ?? []).map(e => e.id as string)
  const heatByEntry = new Map<string, Record<string, any>>()
  if (entryIds.length > 0) {
    const { data: heats } = await service.from('grn_line_heat_sources').select('*').in('testing_entry_id', entryIds)
    for (const h of heats ?? []) heatByEntry.set(h.testing_entry_id, h)
  }

  let progress: Awaited<ReturnType<typeof loadHeatProgress>>
  try {
    progress = await loadHeatProgress(
      service,
      (entries ?? []).map(e => ({ id: e.id as string, grn_line_item_id: lineId, tests_requested: e.tests_requested ?? null })),
    )
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Unable to load heat progress.', status: 500 as const }
  }

  const { events: history, error: historyError } = await loadHistory(service, lineId)

  const rods: RodEntry[] = (entries ?? []).map(e => {
    const hs = heatByEntry.get(e.id)
    const decided = !!hs && hs.qc_status !== 'Pending'
    const received = !!hs && Number(hs.stock_received_qty) > 0
    return {
      id: e.id,
      heat_no: e.heat_no ?? null,
      material_qty: e.material_qty === null || e.material_qty === undefined ? null : Number(e.material_qty),
      uom: e.uom ?? line.uom ?? null,
      complete: !!e.heat_no && e.material_qty !== null && e.material_qty !== undefined,
      locked: decided || received,
      lock_reason: received
        ? 'Already received into stock'
        : decided
          ? `Quality decision recorded (${hs!.qc_status})`
          : null,
      qc_status: hs ? (hs.qc_status as RodEntry['qc_status']) : null,
      stock_received_qty: hs ? Number(hs.stock_received_qty) || 0 : 0,
      updated_by_name: e.updated_by_name ?? null,
      updated_at: e.updated_at ?? null,
      progress: progress.get(e.id) ?? null,
    }
  })

  const recorded = round3(rods.reduce((s, r) => s + (r.material_qty ?? 0), 0))
  const received = round3(line.received_qty)

  // Once a line has been received / decided as one lot, rods can no longer be added to it.
  const lineLevelLocked =
    rods.length === 0 &&
    (Number(line.stock_received_qty) > 0 || Number(line.accepted_qty) > 0 || Number(line.rejected_qty) > 0)

  return {
    status: 200 as const,
    body: {
      line: {
        line_id: line.id,
        grn_id: line.grn_id,
        grn_number: grn.grn_number ?? null,
        receipt_date: grn.grn_date ?? null,
        supplier_name: grn.supplier_name ?? null,
        item_code: line.item_code ?? null,
        item_name: line.item_name ?? item?.item_name ?? null,
        item_type: typeName,
        uom: line.uom ?? null,
        received_qty: received,
        heat_no_on_receipt: line.heat_no ?? null,
      },
      rods,
      history,
      history_error: historyError,
      recorded_qty: recorded,
      unrecorded_qty: round3(received - recorded),
      ready_for_sending: rods.length > 0 && rods.every(r => r.complete),
      line_level_locked: lineLevelLocked,
    },
  }
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ lineId: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { lineId } = await params
  if (!UUID_RE.test(lineId)) return NextResponse.json({ error: 'Invalid receipt line.' }, { status: 400 })

  const service = getServiceClient()
  const result = await loadDetail(service, lineId)
  if (!('body' in result)) return NextResponse.json({ error: result.error }, { status: result.status })
  return NextResponse.json({ ...result.body, can_edit: await canEditRawMaterialTesting(service, user.id) })
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ lineId: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { lineId } = await params
  if (!UUID_RE.test(lineId)) return NextResponse.json({ error: 'Invalid receipt line.' }, { status: 400 })

  const service = getServiceClient()
  if (!(await canEditRawMaterialTesting(service, user.id))) {
    return NextResponse.json({ error: 'You do not have permission to record Raw Material Testing details.' }, { status: 403 })
  }

  let body: { entries?: RodInput[] }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  }
  if (!Array.isArray(body.entries) || body.entries.length === 0) {
    return NextResponse.json({ error: 'Add at least one rod before saving.' }, { status: 400 })
  }
  if (body.entries.some(r => r.id && !UUID_RE.test(String(r.id)))) {
    return NextResponse.json({ error: 'A saved rod reference is invalid. Reload and try again.' }, { status: 400 })
  }

  const detail = await loadDetail(service, lineId)
  const detailBody = 'body' in detail ? detail.body : undefined
  if (!detailBody) {
    return NextResponse.json({ error: 'error' in detail ? detail.error : 'Unable to load this receipt line.' }, { status: detail.status })
  }

  const checked = validateRods(body.entries, detailBody.line.uom)
  if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 })

  const { data: profile } = await service.from('profiles').select('full_name').eq('id', user.id).maybeSingle()
  const userName = profile?.full_name ?? user.email ?? null

  const { data, error } = await service.rpc('rmt_save_entries', {
    p_grn_line_item_id: lineId,
    p_entries: checked.rods,
    p_user_id: user.id,
    p_user_name: userName,
  })
  if (error) {
    if (isMissingObject(error)) return NextResponse.json({ error: RMT_SETUP_HINT }, { status: 503 })
    return NextResponse.json({ error: error.message }, { status: error.code === 'P0001' ? 400 : 500 })
  }
  return NextResponse.json({ success: true, result: data })
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ lineId: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { lineId } = await params
  const entryId = req.nextUrl.searchParams.get('entry') ?? ''
  if (!UUID_RE.test(lineId) || !UUID_RE.test(entryId)) {
    return NextResponse.json({ error: 'Invalid rod reference.' }, { status: 400 })
  }

  const service = getServiceClient()
  if (!(await canEditRawMaterialTesting(service, user.id))) {
    return NextResponse.json({ error: 'You do not have permission to record Raw Material Testing details.' }, { status: 403 })
  }

  const { data: entry } = await service
    .from('raw_material_testing_entries')
    .select('id, grn_line_item_id')
    .eq('id', entryId)
    .maybeSingle()
  if (!entry || entry.grn_line_item_id !== lineId) {
    return NextResponse.json({ error: 'The rod was not found on this receipt line.' }, { status: 404 })
  }

  const { error } = await service.rpc('rmt_delete_entry', { p_entry_id: entryId, p_user_id: user.id })
  if (error) {
    if (isMissingObject(error)) return NextResponse.json({ error: RMT_SETUP_HINT }, { status: 503 })
    return NextResponse.json({ error: error.message }, { status: error.code === 'P0001' ? 400 : 500 })
  }
  return NextResponse.json({ success: true })
}
