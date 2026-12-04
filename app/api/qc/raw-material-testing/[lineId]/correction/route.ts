import { NextRequest, NextResponse } from 'next/server'
import { PO_ATTACHMENT_MAX_BYTES, attachmentExtension } from '@/lib/po-attachments'
import {
  DECISION_REASON_MAX,
  RMT_CORRECTION_SETUP_HINT,
  RMT_REPORT_BUCKET,
  RMT_REPORT_TYPES,
  isTestsOption,
  parseOptionalDate,
  todayIst,
  type CorrectionContext,
  type CorrectionReportContext,
  type DecisionLabel,
} from '@/lib/qc/raw-material-testing'
import {
  canEditRawMaterialTesting,
  getServiceClient,
  getSessionUser,
  isMissingObject,
} from '@/lib/qc/raw-material-testing-server'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const dateOnly = (v: unknown) => (v ? String(v).slice(0, 10) : null)
const numOrNull = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v))

type Service = ReturnType<typeof getServiceClient>

/** A heat can no longer be corrected once Stores has received it. The database re-checks this at save time. */
async function stockBlock(service: Service, heatSourceId: string, received: number): Promise<string | null> {
  if (received > 0) return 'This heat has already been received into stock, so it can no longer be corrected here.'
  const { data } = await service.from('inventory_stock_sources').select('id').eq('heat_source_id', heatSourceId).limit(1)
  if (data && data.length > 0) return 'This heat has already been received into stock, so it can no longer be corrected here.'
  const { data: returned, error } = await service.rpc('rmt_heat_supplier_returned', { p_heat_source_id: heatSourceId })
  if (!error && returned === true) return 'This heat has been returned to the supplier, so it can no longer be corrected here.'
  return null
}

// GET ?entry=<id>: everything the Correct Entry popup needs, including what is protected and why.
export async function GET(req: NextRequest, { params }: { params: Promise<{ lineId: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { lineId } = await params
  const entryId = req.nextUrl.searchParams.get('entry') ?? ''
  if (!UUID_RE.test(lineId) || !UUID_RE.test(entryId)) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  const service = getServiceClient()

  const { data: entry, error: entryError } = await service
    .from('raw_material_testing_entries')
    .select('*')
    .eq('id', entryId)
    .eq('grn_line_item_id', lineId)
    .maybeSingle()
  if (entryError) return NextResponse.json({ error: entryError.message }, { status: 500 })
  if (!entry) return NextResponse.json({ error: 'This heat does not belong to the selected receipt line.' }, { status: 404 })

  const { data: line } = await service.from('grn_line_items').select('*').eq('id', lineId).maybeSingle()
  if (!line) return NextResponse.json({ error: 'The selected receipt line was not found.' }, { status: 404 })
  const { data: grn } = await service.from('grn').select('grn_number, grn_date, supplier_name').eq('id', line.grn_id).maybeSingle()

  const { data: sending, error: sendingError } = await service.from('rmt_sendings').select('*').eq('grn_line_item_id', lineId).maybeSingle()
  if (sendingError) {
    return NextResponse.json(
      { error: isMissingObject(sendingError) ? RMT_CORRECTION_SETUP_HINT : sendingError.message },
      { status: isMissingObject(sendingError) ? 503 : 500 },
    )
  }

  const { data: hs } = await service.from('grn_line_heat_sources').select('*').eq('testing_entry_id', entryId).maybeSingle()

  const { data: siblings } = await service.from('raw_material_testing_entries').select('id, heat_no, material_qty').eq('grn_line_item_id', lineId)
  const siblingIds = (siblings ?? []).filter(s => s.id !== entryId).map(s => s.id as string)
  const siblingName = new Map<string, string>((siblings ?? []).map(s => [s.id as string, (s.heat_no as string | null) ?? '(no heat)']))
  const otherQty = (siblings ?? []).filter(s => s.id !== entryId).reduce((sum, s) => sum + (Number(s.material_qty) || 0), 0)

  const siblingSources = siblingIds.length
    ? ((await service.from('grn_line_heat_sources').select('id, testing_entry_id, qc_status, stock_received_qty').in('testing_entry_id', siblingIds)).data ?? [])
    : []
  let protectedSibling: string | null = null
  let decidedSibling: string | null = null
  for (const s of siblingSources) {
    const name = siblingName.get(s.testing_entry_id as string) ?? '(no heat)'
    if (!protectedSibling && (await stockBlock(service, s.id as string, Number(s.stock_received_qty) || 0))) protectedSibling = name
    if (!decidedSibling && s.qc_status !== 'Pending') decidedSibling = name
  }

  let blocked: string | null = null
  if (!hs) blocked = 'This heat has no saved Heat Number and Material Qty to correct.'
  else if (sending?.status !== 'Sent') blocked = 'Correct Entry applies once sample sending is recorded. Until then, edit this heat directly.'
  else blocked = await stockBlock(service, hs.id as string, Number(hs.stock_received_qty) || 0)

  const sharedNames = siblingIds.map(id => siblingName.get(id) ?? '(no heat)')
  const sendingLocked = protectedSibling
    ? `Testing Lab and Sample Sent Date are shared with Heat ${protectedSibling}, which has already been received into stock or returned to the supplier.`
    : decidedSibling
      ? `Testing Lab and Sample Sent Date are shared with Heat ${decidedSibling}, which has its own Quality decision. Correct that heat first.`
      : null

  // Reports linked to this heat.
  const { data: ownLinks } = await service.from('rmt_report_heats').select('report_id, tests_covered').eq('entry_id', entryId)
  const reportIds = (ownLinks ?? []).map(l => l.report_id as string)
  const reports: CorrectionReportContext[] = []
  if (reportIds.length > 0) {
    const { data: reportRows } = await service.from('rmt_reports').select('*').in('id', reportIds).order('created_at')
    const { data: allLinks } = await service.from('rmt_report_heats').select('report_id, entry_id').in('report_id', reportIds)
    const { data: allEntries } = await service.from('raw_material_testing_entries').select('id, heat_no').eq('grn_line_item_id', lineId)
    const nameById = new Map<string, string>((allEntries ?? []).map(e => [e.id as string, (e.heat_no as string | null) ?? '(no heat)']))
    const { data: allSources } = await service
      .from('grn_line_heat_sources')
      .select('id, testing_entry_id, qc_status, stock_received_qty')
      .in('testing_entry_id', (allEntries ?? []).map(e => e.id as string))
    const sourceByEntry = new Map<string, { id: string; qc_status: string; stock_received_qty: number }>(
      (allSources ?? []).map(s => [s.testing_entry_id as string, { id: s.id as string, qc_status: s.qc_status as string, stock_received_qty: Number(s.stock_received_qty) || 0 }]),
    )
    for (const r of reportRows ?? []) {
      const others = (allLinks ?? []).filter(l => l.report_id === r.id && l.entry_id !== entryId).map(l => l.entry_id as string)
      let lockedReason: string | null = null
      for (const oid of others) {
        const src = sourceByEntry.get(oid)
        const nm = nameById.get(oid) ?? '(no heat)'
        if (src && (await stockBlock(service, src.id, src.stock_received_qty))) {
          lockedReason = `Shared with Heat ${nm}, which has already been received into stock or returned to the supplier. Its Report Number, dates and file are protected.`
          break
        }
        if (src && src.qc_status !== 'Pending') {
          lockedReason = `Shared with Heat ${nm}, which has its own Quality decision. Correct that heat first so its evidence is not changed silently.`
          break
        }
      }
      const own = (ownLinks ?? []).find(l => l.report_id === r.id)
      reports.push({
        id: r.id,
        report_number: r.report_number ?? null,
        report_date: dateOnly(r.report_date),
        report_received_date: dateOnly(r.report_received_date),
        file_name: r.file_name ?? null,
        has_file: !!r.file_path,
        tests_covered: isTestsOption(own?.tests_covered) ? own!.tests_covered as 'UT' | 'Chemical' | 'Both' : null,
        shared_with: others.map(id => nameById.get(id) ?? '(no heat)'),
        fields_locked_reason: lockedReason,
        can_unlink: others.length > 0,
      })
    }
  }

  const decision: DecisionLabel = hs?.qc_status === 'Approved' ? 'Approved for Use' : hs?.qc_status === 'Rejected' ? 'Rejected' : 'Pending'

  const body: CorrectionContext = {
    entry_id: entryId,
    eligible: !blocked,
    blocked_reason: blocked,
    can_edit: await canEditRawMaterialTesting(service, user.id),
    decision,
    heat_no: entry.heat_no ?? null,
    material_qty: numOrNull(entry.material_qty),
    tests_requested: isTestsOption(entry.tests_requested) ? entry.tests_requested : null,
    testing_lab: sending?.testing_lab ?? null,
    sample_sent_date: dateOnly(sending?.sample_sent_date),
    sending_shared_with: sharedNames,
    sending_locked_reason: sendingLocked,
    other_qty: otherQty,
    today: todayIst(),
    receipt_date: dateOnly(grn?.grn_date),
    line: {
      grn_number: grn?.grn_number ?? null,
      supplier_name: grn?.supplier_name ?? null,
      item_code: line.item_code ?? null,
      item_name: line.item_name ?? null,
      uom: line.uom ?? null,
      received_qty: Number(line.received_qty) || 0,
    },
    reports,
  }
  return NextResponse.json(body)
}

interface CorrectionBody {
  action?: string
  entry_id?: string
  name?: string
  size?: number
  reason?: string
  heat_no?: string
  material_qty?: string | number
  tests_requested?: string
  testing_lab?: string
  sample_sent_date?: string | null
  reports?: {
    report_id?: string | null
    unlink?: boolean
    report_number?: string | null
    report_date?: string | null
    report_received_date?: string | null
    tests_covered?: string | null
    file?: { id?: string; name?: string } | null
  }[]
}

// POST { action: 'prepare', name, size } -> signed upload target for a replacement / new report file.
// POST { action: 'save', ... }           -> verifies new files, then calls rmt_correct_entry (all rules enforced again there).
export async function POST(req: NextRequest, { params }: { params: Promise<{ lineId: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { lineId } = await params
  if (!UUID_RE.test(lineId)) return NextResponse.json({ error: 'Invalid receipt line.' }, { status: 400 })

  const service = getServiceClient()
  if (!(await canEditRawMaterialTesting(service, user.id))) {
    return NextResponse.json({ error: 'You do not have permission to correct Raw Material Testing entries.' }, { status: 403 })
  }

  let body: CorrectionBody
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  }

  if (body.action === 'prepare') {
    const name = String(body.name ?? '')
    const ext = attachmentExtension(name)
    const size = Number(body.size)
    if (!RMT_REPORT_TYPES[ext]) return NextResponse.json({ error: `"${name}" is not allowed. Only PDF, JPG and PNG report files can be attached.` }, { status: 400 })
    if (!Number.isFinite(size) || size <= 0) return NextResponse.json({ error: `"${name}" is empty.` }, { status: 400 })
    if (size > PO_ATTACHMENT_MAX_BYTES) return NextResponse.json({ error: `"${name}" is larger than 20 MB.` }, { status: 400 })

    const fileId = crypto.randomUUID()
    const path = `${lineId}/${fileId}.${ext}`
    const { data, error } = await service.storage.from(RMT_REPORT_BUCKET).createSignedUploadUrl(path)
    if (error || !data) return NextResponse.json({ error: error?.message ?? 'Could not start the upload.' }, { status: 500 })
    return NextResponse.json({ fileId, path, token: data.token })
  }

  if (body.action !== 'save') return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })

  const entryId = String(body.entry_id ?? '')
  if (!UUID_RE.test(entryId)) return NextResponse.json({ error: 'A heat reference is invalid. Reload and try again.' }, { status: 400 })

  const reason = String(body.reason ?? '').trim()
  if (!reason) return NextResponse.json({ error: 'Enter the reason for the correction.' }, { status: 400 })
  if (reason.length > DECISION_REASON_MAX) {
    return NextResponse.json({ error: `The reason can be at most ${DECISION_REASON_MAX} characters.` }, { status: 400 })
  }

  const { data: entry } = await service
    .from('raw_material_testing_entries')
    .select('id')
    .eq('id', entryId)
    .eq('grn_line_item_id', lineId)
    .maybeSingle()
  if (!entry) return NextResponse.json({ error: 'This heat does not belong to the selected receipt line.' }, { status: 404 })

  const changes: Record<string, unknown> = {}
  if (body.heat_no !== undefined) changes.heat_no = String(body.heat_no ?? '').trim()
  if (body.material_qty !== undefined) {
    const raw = String(body.material_qty ?? '').trim()
    if (raw !== '' && !Number.isFinite(Number(raw))) return NextResponse.json({ error: 'Material Qty must be a number.' }, { status: 400 })
    changes.material_qty = raw
  }
  if (body.tests_requested !== undefined) {
    const t = String(body.tests_requested ?? '').trim()
    if (t && !isTestsOption(t)) return NextResponse.json({ error: 'Tests Requested must be UT, Chemical or Both.' }, { status: 400 })
    changes.tests_requested = t
  }
  if (body.testing_lab !== undefined) changes.testing_lab = String(body.testing_lab ?? '').trim()
  if (body.sample_sent_date !== undefined) {
    const d = parseOptionalDate(body.sample_sent_date)
    if (d === undefined) return NextResponse.json({ error: 'Sample Sent Date is not a valid date.' }, { status: 400 })
    changes.sample_sent_date = d ?? ''
  }

  const uploadedPaths: string[] = []
  const reportChanges: Record<string, unknown>[] = []
  for (const r of body.reports ?? []) {
    const reportId = r.report_id ? String(r.report_id) : null
    if (reportId && !UUID_RE.test(reportId)) return NextResponse.json({ error: 'Invalid report.' }, { status: 400 })
    const covered = String(r.tests_covered ?? '').trim()
    if (covered && !isTestsOption(covered)) return NextResponse.json({ error: 'Tests Covered must be UT, Chemical or Both.' }, { status: 400 })

    const item: Record<string, unknown> = { report_id: reportId, unlink: !!r.unlink, tests_covered: covered }
    if (!r.unlink) {
      if (r.report_number !== undefined) item.report_number = String(r.report_number ?? '').trim()
      for (const key of ['report_date', 'report_received_date'] as const) {
        if (r[key] === undefined) continue
        const d = parseOptionalDate(r[key])
        if (d === undefined) return NextResponse.json({ error: `${key === 'report_date' ? 'Report Date' : 'Report Received Date'} is not a valid date.` }, { status: 400 })
        item[key] = d ?? ''
      }
      if (r.file) {
        const fileId = String(r.file.id ?? '')
        const name = String(r.file.name ?? '')
        const ext = attachmentExtension(name)
        if (!UUID_RE.test(fileId) || !RMT_REPORT_TYPES[ext]) return NextResponse.json({ error: 'Invalid upload.' }, { status: 400 })
        const path = `${lineId}/${fileId}.${ext}`
        const { data: found, error: listError } = await service.storage.from(RMT_REPORT_BUCKET).list(lineId, { search: fileId, limit: 5 })
        const stored = found?.find(o => o.name === `${fileId}.${ext}`)
        if (listError || !stored) return NextResponse.json({ error: 'The file was not saved. Please try uploading again.' }, { status: 400 })
        const size = Number((stored.metadata as { size?: number } | null)?.size ?? 0)
        if (!size || size > PO_ATTACHMENT_MAX_BYTES) {
          await service.storage.from(RMT_REPORT_BUCKET).remove([path])
          return NextResponse.json({ error: `"${name}" is empty or larger than 20 MB.` }, { status: 400 })
        }
        uploadedPaths.push(path)
        item.file = { id: fileId, path, name, size, type: RMT_REPORT_TYPES[ext] }
      }
    }
    reportChanges.push(item)
  }
  if (reportChanges.length > 0) changes.reports = reportChanges

  const { data: profile } = await service.from('profiles').select('full_name').eq('id', user.id).maybeSingle()
  const userName = profile?.full_name ?? user.email ?? null

  const { data, error } = await service.rpc('rmt_correct_entry', {
    p_entry_id: entryId,
    p_reason: reason,
    p_changes: changes,
    p_user_id: user.id,
    p_user_name: userName,
  })
  if (error) {
    // Files uploaded for a save that did not happen would be orphaned; the earlier file is never touched.
    if (uploadedPaths.length > 0) await service.storage.from(RMT_REPORT_BUCKET).remove(uploadedPaths)
    if (isMissingObject(error)) return NextResponse.json({ error: RMT_CORRECTION_SETUP_HINT }, { status: 503 })
    return NextResponse.json({ error: error.message }, { status: error.code === 'P0001' ? 400 : 500 })
  }
  if ((data as { no_change?: boolean } | null)?.no_change && uploadedPaths.length > 0) {
    await service.storage.from(RMT_REPORT_BUCKET).remove(uploadedPaths)
  }
  return NextResponse.json({ success: true, result: data })
}
