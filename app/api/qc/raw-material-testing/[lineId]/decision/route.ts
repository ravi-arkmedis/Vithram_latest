import { NextRequest, NextResponse } from 'next/server'
import { DECISION_REASON_MAX, RMT_DECISION_SETUP_HINT } from '@/lib/qc/raw-material-testing'
import {
  canEditRawMaterialTesting,
  getServiceClient,
  getSessionUser,
  isMissingObject,
} from '@/lib/qc/raw-material-testing-server'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

interface DecisionBody {
  action?: string
  entry_id?: string
  reason?: string | null
}

// POST: Approve for Use / Reject / Correct Entry for ONE heat. Every rule is enforced again in the database
// (rmt_decide_heat / rmt_correct_decision); a repeated identical request returns the saved decision.
export async function POST(req: NextRequest, { params }: { params: Promise<{ lineId: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { lineId } = await params
  if (!UUID_RE.test(lineId)) return NextResponse.json({ error: 'Invalid receipt line.' }, { status: 400 })

  const service = getServiceClient()
  if (!(await canEditRawMaterialTesting(service, user.id))) {
    return NextResponse.json({ error: 'You do not have permission to record Quality decisions.' }, { status: 403 })
  }

  let body: DecisionBody
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  }

  const action = String(body.action ?? '')
  if (!['approve', 'reject', 'correct'].includes(action)) {
    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
  }
  const entryId = String(body.entry_id ?? '')
  if (!UUID_RE.test(entryId)) return NextResponse.json({ error: 'A heat reference is invalid. Reload and try again.' }, { status: 400 })

  const reason = String(body.reason ?? '').trim()
  if (action !== 'approve') {
    if (!reason) {
      return NextResponse.json(
        { error: action === 'reject' ? 'Enter the Rejection Reason.' : 'Enter the reason for the correction.' },
        { status: 400 },
      )
    }
    if (reason.length > DECISION_REASON_MAX) {
      return NextResponse.json({ error: `The reason can be at most ${DECISION_REASON_MAX} characters.` }, { status: 400 })
    }
  }

  // The heat must belong to the receipt line being viewed.
  const { data: entry } = await service
    .from('raw_material_testing_entries')
    .select('id')
    .eq('id', entryId)
    .eq('grn_line_item_id', lineId)
    .maybeSingle()
  if (!entry) return NextResponse.json({ error: 'This heat does not belong to the selected receipt line.' }, { status: 404 })

  const { data: profile } = await service.from('profiles').select('full_name').eq('id', user.id).maybeSingle()
  const userName = profile?.full_name ?? user.email ?? null

  const { data, error } =
    action === 'correct'
      ? await service.rpc('rmt_correct_decision', {
          p_entry_id: entryId,
          p_reason: reason,
          p_user_id: user.id,
          p_user_name: userName,
        })
      : await service.rpc('rmt_decide_heat', {
          p_entry_id: entryId,
          p_decision: action === 'approve' ? 'Approved' : 'Rejected',
          p_reason: action === 'reject' ? reason : null,
          p_user_id: user.id,
          p_user_name: userName,
        })

  if (error) {
    if (isMissingObject(error)) return NextResponse.json({ error: RMT_DECISION_SETUP_HINT }, { status: 503 })
    return NextResponse.json({ error: error.message }, { status: error.code === 'P0001' ? 400 : 500 })
  }
  return NextResponse.json({ success: true, result: data })
}
