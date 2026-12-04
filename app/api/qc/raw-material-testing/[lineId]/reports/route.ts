import { NextRequest, NextResponse } from 'next/server'
import { PO_ATTACHMENT_MAX_BYTES, attachmentExtension } from '@/lib/po-attachments'
import {
  RMT_REPORT_BUCKET,
  RMT_REPORT_TYPES,
  RMT_SENDING_SETUP_HINT,
  isTestsOption,
  parseOptionalDate,
  todayIst,
  type HeatReportStatus,
  type ReportRow,
  type ReportsResponse,
} from '@/lib/qc/raw-material-testing'
import {
  canEditRawMaterialTesting,
  getServiceClient,
  getSessionUser,
  isMissingObject,
} from '@/lib/qc/raw-material-testing-server'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function validateReportFile(name: string, size: number): string | null {
  const ext = attachmentExtension(name)
  if (!RMT_REPORT_TYPES[ext]) return `"${name}" is not allowed. Only PDF, JPG and PNG report files can be attached.`
  if (!Number.isFinite(size) || size <= 0) return `"${name}" is empty.`
  if (size > PO_ATTACHMENT_MAX_BYTES) return `"${name}" is larger than 20 MB.`
  return null
}

// GET: every report on this receipt line with its heat links, plus per-heat completeness from the database function.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ lineId: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { lineId } = await params
  if (!UUID_RE.test(lineId)) return NextResponse.json({ error: 'Invalid receipt line.' }, { status: 400 })

  const service = getServiceClient()

  const { data: sending, error: sendingError } = await service
    .from('rmt_sendings')
    .select('status, sample_sent_date')
    .eq('grn_line_item_id', lineId)
    .maybeSingle()
  if (sendingError) {
    return NextResponse.json(
      { error: isMissingObject(sendingError) ? RMT_SENDING_SETUP_HINT : sendingError.message },
      { status: isMissingObject(sendingError) ? 503 : 500 },
    )
  }

  const { data: entries } = await service
    .from('raw_material_testing_entries')
    .select('id, heat_no')
    .eq('grn_line_item_id', lineId)
  const heatNo = new Map<string, string | null>((entries ?? []).map(e => [e.id as string, (e.heat_no as string | null) ?? null]))
  const entryIds = [...heatNo.keys()]

  const decided = new Set<string>()
  if (entryIds.length > 0) {
    const { data: sources } = await service
      .from('grn_line_heat_sources')
      .select('testing_entry_id, qc_status')
      .in('testing_entry_id', entryIds)
    for (const s of sources ?? []) if (s.qc_status !== 'Pending') decided.add(s.testing_entry_id as string)
  }

  const { data: reports, error: reportsError } = await service
    .from('rmt_reports')
    .select('*')
    .eq('grn_line_item_id', lineId)
    .order('created_at')
  if (reportsError) {
    return NextResponse.json(
      { error: isMissingObject(reportsError) ? RMT_SENDING_SETUP_HINT : reportsError.message },
      { status: isMissingObject(reportsError) ? 503 : 500 },
    )
  }

  const reportIds = (reports ?? []).map(r => r.id as string)
  const linksByReport = new Map<string, { entry_id: string; tests_covered: string | null }[]>()
  if (reportIds.length > 0) {
    const { data: links } = await service.from('rmt_report_heats').select('report_id, entry_id, tests_covered').in('report_id', reportIds)
    for (const l of links ?? []) {
      const list = linksByReport.get(l.report_id) ?? []
      list.push({ entry_id: l.entry_id, tests_covered: l.tests_covered })
      linksByReport.set(l.report_id, list)
    }
  }

  const rows: ReportRow[] = (reports ?? []).map(r => {
    const heats = (linksByReport.get(r.id) ?? []).map(l => ({
      entry_id: l.entry_id,
      heat_no: heatNo.get(l.entry_id) ?? null,
      tests_covered: isTestsOption(l.tests_covered) ? l.tests_covered : null,
    }))
    const missing: string[] = []
    if (!r.file_path) missing.push('Report file')
    if (!r.report_number) missing.push('Report Number')
    if (!r.report_date) missing.push('Report Date')
    if (heats.some(h => !h.tests_covered)) missing.push('Tests Covered')
    return {
      id: r.id,
      report_number: r.report_number ?? null,
      report_date: r.report_date ? String(r.report_date).slice(0, 10) : null,
      report_received_date: r.report_received_date ? String(r.report_received_date).slice(0, 10) : null,
      file_name: r.file_name ?? null,
      file_size: r.file_size === null || r.file_size === undefined ? null : Number(r.file_size),
      has_file: !!r.file_path,
      complete: missing.length === 0 && heats.length > 0,
      missing,
      locked: heats.some(h => decided.has(h.entry_id)),
      heats,
      created_by_name: r.created_by_name ?? null,
      created_at: r.created_at ?? null,
    }
  })

  const { data: status } = await service.rpc('rmt_heat_report_status', { p_grn_line_item_id: lineId })
  const heats: HeatReportStatus[] = (status ?? []).map((s: Record<string, any>) => ({
    entry_id: s.entry_id,
    heat_no: heatNo.get(s.entry_id) ?? null,
    tests_requested: isTestsOption(s.tests_requested) ? s.tests_requested : null,
    ut_covered: !!s.ut_covered,
    chemical_covered: !!s.chemical_covered,
    complete: !!s.complete,
    locked: decided.has(s.entry_id),
  }))

  const body: ReportsResponse = {
    sent: sending?.status === 'Sent',
    sample_sent_date: sending?.sample_sent_date ? String(sending.sample_sent_date).slice(0, 10) : null,
    today: todayIst(),
    reports: rows,
    heats,
    can_edit: await canEditRawMaterialTesting(service, user.id),
  }
  return NextResponse.json(body)
}

interface SaveBody {
  action?: string
  name?: string
  size?: number
  report_id?: string | null
  report_number?: string | null
  report_date?: string | null
  report_received_date?: string | null
  file?: { id?: string; name?: string } | null
  heats?: { entry_id?: string; tests_covered?: string | null }[]
}

// POST { action: 'prepare', name, size }  -> signed upload target. Nothing is saved as evidence yet.
// POST { action: 'save', ... }            -> verifies the stored file, then saves the report against the selected heats.
export async function POST(req: NextRequest, { params }: { params: Promise<{ lineId: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { lineId } = await params
  if (!UUID_RE.test(lineId)) return NextResponse.json({ error: 'Invalid receipt line.' }, { status: 400 })

  const service = getServiceClient()
  if (!(await canEditRawMaterialTesting(service, user.id))) {
    return NextResponse.json({ error: 'You do not have permission to record laboratory reports.' }, { status: 403 })
  }

  let body: SaveBody
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  }

  if (body.action === 'prepare') {
    const name = String(body.name ?? '')
    const invalid = validateReportFile(name, Number(body.size))
    if (invalid) return NextResponse.json({ error: invalid }, { status: 400 })

    const { data: sending } = await service
      .from('rmt_sendings')
      .select('status')
      .eq('grn_line_item_id', lineId)
      .maybeSingle()
    if (sending?.status !== 'Sent') {
      return NextResponse.json({ error: 'Record Sample Sending before adding laboratory reports.' }, { status: 400 })
    }

    const fileId = crypto.randomUUID()
    const path = `${lineId}/${fileId}.${attachmentExtension(name)}`
    const { data, error } = await service.storage.from(RMT_REPORT_BUCKET).createSignedUploadUrl(path)
    if (error || !data) {
      return NextResponse.json({ error: error?.message ?? `Could not start the upload. ${RMT_SENDING_SETUP_HINT}` }, { status: 500 })
    }
    return NextResponse.json({ fileId, path, token: data.token })
  }

  if (body.action !== 'save') return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })

  const reportId = body.report_id ? String(body.report_id) : null
  if (reportId && !UUID_RE.test(reportId)) return NextResponse.json({ error: 'Invalid report.' }, { status: 400 })

  const reportDate = parseOptionalDate(body.report_date)
  const receivedDate = parseOptionalDate(body.report_received_date)
  if (reportDate === undefined) return NextResponse.json({ error: 'Report Date is not a valid date.' }, { status: 400 })
  if (receivedDate === undefined) return NextResponse.json({ error: 'Report Received Date is not a valid date.' }, { status: 400 })

  if (!Array.isArray(body.heats) || body.heats.length === 0) {
    return NextResponse.json({ error: 'Select at least one Heat Number covered by this report.' }, { status: 400 })
  }
  const heats: { entry_id: string; tests_covered: string }[] = []
  for (const h of body.heats) {
    const entryId = String(h.entry_id ?? '')
    const covered = String(h.tests_covered ?? '').trim()
    if (!UUID_RE.test(entryId)) return NextResponse.json({ error: 'A selected Heat Number is invalid. Reload and try again.' }, { status: 400 })
    if (covered && !isTestsOption(covered)) return NextResponse.json({ error: 'Tests Covered must be UT, Chemical or Both.' }, { status: 400 })
    heats.push({ entry_id: entryId, tests_covered: covered })
  }

  // A newly uploaded file must really exist in storage and meet the type / size rules before it can count as evidence.
  let filePayload: { id: string; path: string; name: string; size: number; type: string } | null = null
  if (body.file) {
    const fileId = String(body.file.id ?? '')
    const name = String(body.file.name ?? '')
    const ext = attachmentExtension(name)
    if (!UUID_RE.test(fileId) || !RMT_REPORT_TYPES[ext]) {
      return NextResponse.json({ error: 'Invalid upload.' }, { status: 400 })
    }
    const path = `${lineId}/${fileId}.${ext}`
    const { data: found, error: listError } = await service.storage.from(RMT_REPORT_BUCKET).list(lineId, { search: fileId, limit: 5 })
    const stored = found?.find(o => o.name === `${fileId}.${ext}`)
    if (listError || !stored) {
      return NextResponse.json({ error: 'The file was not saved. Please try uploading again.' }, { status: 400 })
    }
    const size = Number((stored.metadata as { size?: number } | null)?.size ?? 0)
    if (!size || size > PO_ATTACHMENT_MAX_BYTES) {
      await service.storage.from(RMT_REPORT_BUCKET).remove([path])
      return NextResponse.json({ error: `"${name}" is empty or larger than 20 MB.` }, { status: 400 })
    }
    filePayload = { id: fileId, path, name, size, type: RMT_REPORT_TYPES[ext] }
  }

  const { data: profile } = await service.from('profiles').select('full_name').eq('id', user.id).maybeSingle()
  const userName = profile?.full_name ?? user.email ?? null

  const { data, error } = await service.rpc('rmt_save_report', {
    p_grn_line_item_id: lineId,
    p_report_id: reportId,
    p_report_number: String(body.report_number ?? '').trim() || null,
    p_report_date: reportDate,
    p_received_date: receivedDate,
    p_file: filePayload,
    p_heats: heats,
    p_user_id: user.id,
    p_user_name: userName,
  })
  if (error) {
    if (filePayload) await service.storage.from(RMT_REPORT_BUCKET).remove([filePayload.path])
    if (isMissingObject(error)) return NextResponse.json({ error: RMT_SENDING_SETUP_HINT }, { status: 503 })
    return NextResponse.json({ error: error.message }, { status: error.code === 'P0001' ? 400 : 500 })
  }

  const replaced = (data as { replaced_path?: string | null } | null)?.replaced_path
  if (replaced) await service.storage.from(RMT_REPORT_BUCKET).remove([replaced])
  return NextResponse.json({ success: true, result: data })
}
