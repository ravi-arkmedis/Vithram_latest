import { NextRequest, NextResponse } from 'next/server'
import {
  RMT_SENDING_SETUP_HINT,
  isTestsOption,
  parseOptionalDate,
  todayIst,
  type SendingResponse,
  type TestsOption,
} from '@/lib/qc/raw-material-testing'
import {
  canEditRawMaterialTesting,
  getServiceClient,
  getSessionUser,
  isMissingObject,
} from '@/lib/qc/raw-material-testing-server'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Service = ReturnType<typeof getServiceClient>

async function receiptDateFor(service: Service, lineId: string): Promise<string | null | 'missing'> {
  const { data: line } = await service.from('grn_line_items').select('grn_id').eq('id', lineId).maybeSingle()
  if (!line) return 'missing'
  const { data: grn } = await service.from('grn').select('grn_date').eq('id', line.grn_id).maybeSingle()
  return grn?.grn_date ? String(grn.grn_date).slice(0, 10) : null
}

// GET: saved sending (if any), each rod's Tests Requested, and previously saved laboratory names for suggestions.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ lineId: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { lineId } = await params
  if (!UUID_RE.test(lineId)) return NextResponse.json({ error: 'Invalid receipt line.' }, { status: 400 })

  const service = getServiceClient()
  const receipt = await receiptDateFor(service, lineId)
  if (receipt === 'missing') return NextResponse.json({ error: 'The selected receipt line was not found.' }, { status: 404 })

  const { data: sending, error: sendingError } = await service
    .from('rmt_sendings')
    .select('id, status, testing_lab, sample_sent_date, sent_at, sent_by_name')
    .eq('grn_line_item_id', lineId)
    .maybeSingle()
  if (sendingError) {
    return NextResponse.json(
      { error: isMissingObject(sendingError) ? RMT_SENDING_SETUP_HINT : sendingError.message },
      { status: isMissingObject(sendingError) ? 503 : 500 },
    )
  }

  const { data: entries, error: entriesError } = await service
    .from('raw_material_testing_entries')
    .select('id, tests_requested')
    .eq('grn_line_item_id', lineId)
  if (entriesError) {
    return NextResponse.json(
      { error: /tests_requested/i.test(entriesError.message) || isMissingObject(entriesError) ? RMT_SENDING_SETUP_HINT : entriesError.message },
      { status: 503 },
    )
  }
  const tests: Record<string, TestsOption | null> = {}
  for (const e of entries ?? []) tests[e.id] = isTestsOption(e.tests_requested) ? e.tests_requested : null

  // Names are suggested from earlier sendings only. There is no laboratory master.
  const { data: labRows } = await service
    .from('rmt_sendings')
    .select('testing_lab')
    .not('testing_lab', 'is', null)
    .order('updated_at', { ascending: false })
    .limit(500)
  const seen = new Set<string>()
  const labs: string[] = []
  for (const row of labRows ?? []) {
    const name = String(row.testing_lab ?? '').trim()
    const key = name.toLowerCase()
    if (name && !seen.has(key)) {
      seen.add(key)
      labs.push(name)
    }
  }
  labs.sort((a, b) => a.localeCompare(b))

  const body: SendingResponse = {
    sending: sending
      ? {
          id: sending.id,
          status: sending.status,
          testing_lab: sending.testing_lab ?? null,
          sample_sent_date: sending.sample_sent_date ? String(sending.sample_sent_date).slice(0, 10) : null,
          sent_at: sending.sent_at ?? null,
          sent_by_name: sending.sent_by_name ?? null,
        }
      : null,
    tests,
    labs,
    today: todayIst(),
    receipt_date: receipt,
    can_edit: await canEditRawMaterialTesting(service, user.id),
  }
  return NextResponse.json(body)
}

interface SendingBody {
  tests?: { entry_id?: string; tests_requested?: string | null }[]
  testing_lab?: string | null
  sample_sent_date?: string | null
}

async function run(req: NextRequest, params: Promise<{ lineId: string }>, record: boolean) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { lineId } = await params
  if (!UUID_RE.test(lineId)) return NextResponse.json({ error: 'Invalid receipt line.' }, { status: 400 })

  const service = getServiceClient()
  if (!(await canEditRawMaterialTesting(service, user.id))) {
    return NextResponse.json({ error: 'You do not have permission to record Raw Material Testing details.' }, { status: 403 })
  }

  let body: SendingBody
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  }
  if (!Array.isArray(body.tests)) return NextResponse.json({ error: 'Tests Requested entries are missing.' }, { status: 400 })

  const tests: { entry_id: string; tests_requested: string }[] = []
  for (const t of body.tests) {
    const entryId = String(t.entry_id ?? '')
    const value = String(t.tests_requested ?? '').trim()
    if (!UUID_RE.test(entryId)) return NextResponse.json({ error: 'A rod reference is invalid. Reload and try again.' }, { status: 400 })
    if (value && !isTestsOption(value)) return NextResponse.json({ error: 'Tests Requested must be UT, Chemical or Both.' }, { status: 400 })
    tests.push({ entry_id: entryId, tests_requested: value })
  }

  const lab = String(body.testing_lab ?? '').trim()
  if (lab.length > 200) return NextResponse.json({ error: 'Testing Lab can be at most 200 characters.' }, { status: 400 })

  const date = parseOptionalDate(body.sample_sent_date)
  if (date === undefined) return NextResponse.json({ error: 'Sample Sent Date is not a valid date.' }, { status: 400 })
  if (date && date > todayIst()) return NextResponse.json({ error: 'Sample Sent Date cannot be in the future.' }, { status: 400 })

  const receipt = await receiptDateFor(service, lineId)
  if (receipt === 'missing') return NextResponse.json({ error: 'The saved receipt connection was not found.' }, { status: 404 })
  if (date && receipt && date < receipt) {
    return NextResponse.json({ error: `Sample Sent Date cannot be before the GRN Receipt Date (${receipt}).` }, { status: 400 })
  }

  const { data: profile } = await service.from('profiles').select('full_name').eq('id', user.id).maybeSingle()
  const userName = profile?.full_name ?? user.email ?? null

  const { data, error } = await service.rpc(record ? 'rmt_record_sending' : 'rmt_save_sending_draft', {
    p_grn_line_item_id: lineId,
    p_tests: tests,
    p_testing_lab: lab || null,
    p_sample_sent_date: date,
    p_user_id: user.id,
    p_user_name: userName,
  })
  if (error) {
    if (isMissingObject(error)) return NextResponse.json({ error: RMT_SENDING_SETUP_HINT }, { status: 503 })
    return NextResponse.json({ error: error.message }, { status: error.code === 'P0001' ? 400 : 500 })
  }
  return NextResponse.json({ success: true, result: data })
}

// PUT: progress save. Never marks samples as sent.
export async function PUT(req: NextRequest, { params }: { params: Promise<{ lineId: string }> }) {
  return run(req, params, false)
}

// POST: Record Sample Sending. Validated in the database, recorded once, safe to retry.
export async function POST(req: NextRequest, { params }: { params: Promise<{ lineId: string }> }) {
  return run(req, params, true)
}
