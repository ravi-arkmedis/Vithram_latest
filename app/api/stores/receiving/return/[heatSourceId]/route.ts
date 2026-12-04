import { NextResponse } from 'next/server'
import { requireStoresAccess } from '@/lib/stores/access'
import { CORRECTION_SETUP_HINT } from '@/lib/stores/supplier-return'
import { getServiceClient, getSessionUser, isMissingObject } from '@/lib/qc/raw-material-testing-server'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const istDate = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

// GET : the latest saved supplier return of ONE heat plus its read-only correction History.
// Read-only. The Correct Return form is always filled from this response, never from a stale list row.
export async function GET(_req: Request, { params }: { params: Promise<{ heatSourceId: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const denied = await requireStoresAccess(service, user.id)
  if (denied) return denied

  const { heatSourceId } = await params
  if (!UUID.test(heatSourceId)) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  const { data: ret, error: retError } = await service
    .from('stores_supplier_returns')
    .select('*')
    .eq('heat_source_id', heatSourceId)
    .maybeSingle()
  if (retError) {
    if (isMissingObject(retError)) return NextResponse.json({ error: CORRECTION_SETUP_HINT, setup_required: true }, { status: 500 })
    return NextResponse.json({ error: retError.message }, { status: 500 })
  }
  if (!ret) return NextResponse.json({ error: 'No supplier return is saved for this heat.' }, { status: 404 })
  if (!('correction_version' in ret)) {
    return NextResponse.json({ error: CORRECTION_SETUP_HINT, setup_required: true }, { status: 500 })
  }

  const { data: corrections, error: corrError } = await service
    .from('stores_supplier_return_corrections')
    .select('*')
    .eq('return_id', ret.id)
    .order('correction_no', { ascending: true })
  if (corrError) {
    if (isMissingObject(corrError)) return NextResponse.json({ error: CORRECTION_SETUP_HINT, setup_required: true }, { status: 500 })
    return NextResponse.json({ error: corrError.message }, { status: 500 })
  }

  // Earliest allowed Return Date is the effective Quality rejection date (IST); latest is today (IST).
  let decidedAt: string | null = ret.rejected_at ?? null
  if (ret.testing_entry_id) {
    const { data: dec } = await service.from('rmt_heat_decisions').select('decided_at').eq('entry_id', ret.testing_entry_id).maybeSingle()
    if (dec?.decided_at) decidedAt = dec.decided_at
  }

  type CorrectionRow = {
    id: string
    correction_no: number
    field_name: 'return_date' | 'document_reference' | 'attachment'
    previous_value: string | null
    new_value: string | null
    previous_file_path: string | null
    previous_file_name: string | null
    new_file_path: string | null
    new_file_name: string | null
    reason: string
    corrected_by_name: string | null
    corrected_at: string
  }
  const grouped = new Map<number, { correction_no: number; corrected_at: string; corrected_by_name: string | null; reason: string; changes: unknown[] }>()
  for (const c of (corrections ?? []) as CorrectionRow[]) {
    const group = grouped.get(c.correction_no) ?? {
      correction_no: c.correction_no,
      corrected_at: c.corrected_at,
      corrected_by_name: c.corrected_by_name,
      reason: c.reason,
      changes: [],
    }
    group.changes.push({
      id: c.id,
      field: c.field_name,
      previous: c.previous_value,
      new: c.new_value,
      previous_file_name: c.previous_file_name,
      new_file_name: c.new_file_name,
      has_previous_file: !!c.previous_file_path,
      has_new_file: !!c.new_file_path,
    })
    grouped.set(c.correction_no, group)
  }

  return NextResponse.json({
    saved: {
      heat_source_id: ret.heat_source_id,
      version: Number(ret.correction_version ?? 0),
      grn_number: ret.grn_number,
      supplier_name: ret.supplier_name,
      item_code: ret.item_code,
      item_name: ret.item_name,
      heat_no: ret.heat_no,
      rejection_reason: ret.rejection_reason,
      returned_qty: Number(ret.returned_qty),
      uom: ret.uom,
      return_date: ret.return_date,
      document_reference: ret.document_reference,
      file_name: ret.file_name,
      has_file: !!ret.file_path,
      recorded_at: ret.recorded_at,
      recorded_by_name: ret.recorded_by_name,
      last_corrected_at: ret.last_corrected_at ?? null,
      last_corrected_by_name: ret.last_corrected_by_name ?? null,
      min_return_date: decidedAt ? istDate(new Date(decidedAt)) : null,
      max_return_date: istDate(new Date()),
    },
    original: {
      return_date: ret.original_return_date ?? ret.return_date,
      document_reference: ret.original_document_reference ?? ret.document_reference,
      file_name: ret.original_file_name ?? null,
      has_file: !!ret.original_file_path,
      recorded_at: ret.recorded_at,
      recorded_by_name: ret.recorded_by_name,
    },
    corrections: Array.from(grouped.values()),
  })
}
