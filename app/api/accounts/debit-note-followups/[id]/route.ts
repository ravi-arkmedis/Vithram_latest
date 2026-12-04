import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { requireDebitNoteAccess } from '@/lib/accounts-debit-note-access'
import { todayInIst } from '@/lib/work-order-header'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const SETUP_HINT = 'Debit Note Follow-up actions need database script 194_accounts_debit_note_followup_actions.sql to be run in Supabase first.'

function getServiceClient() {
  return createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
}

function isRealDate(v: string): boolean {
  if (!ISO_DATE.test(v)) return false
  const d = new Date(`${v}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
}

function dateError(sentDate: string, qcDate: string | null): string | null {
  if (!isRealDate(sentDate)) return 'Enter a valid Sent Date.'
  if (!qcDate || !isRealDate(qcDate)) return 'Saved QC Rejection Date is unavailable. Verify the QC audit before marking the debit note sent.'
  if (sentDate > todayInIst()) return 'Sent Date cannot be in the future.'
  if (qcDate && sentDate < qcDate) return `Sent Date cannot be before the QC rejection date (${qcDate}).`
  return null
}

// GET /api/accounts/debit-note-followups/[id] - one entry plus its Sent / correction history.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'Invalid entry id.' }, { status: 400 })

  const service = getServiceClient()
  const denied = await requireDebitNoteAccess(service, user.id)
  if (denied) return denied

  const { data: entry, error } = await service.from('jo_debit_note_followups').select('*').eq('id', id).maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!entry) return NextResponse.json({ error: 'Entry not found.' }, { status: 404 })

  const { data: events, error: eventsError } = await service
    .from('jo_debit_note_followup_events')
    .select('*')
    .eq('followup_id', id)
    .order('created_at', { ascending: true })
  const historyMissing = !!eventsError && /jo_debit_note_followup_events|does not exist|schema cache/i.test(eventsError.message)
  if (eventsError && !historyMissing) return NextResponse.json({ error: eventsError.message }, { status: 500 })

  return NextResponse.json({ entry, events: events ?? [], actionsSetupMissing: historyMissing })
}

// POST /api/accounts/debit-note-followups/[id]
//   { action: 'save_remarks', remarks }
//   { action: 'mark_sent', sent_date }
//   { action: 'correct_sent', sent_date, remarks, reason }
// Only the Accounts-owned fields of the follow-up entry change. QC, GRN, JO, WO, stock and WIP are never touched.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'Invalid entry id.' }, { status: 400 })

  const body = await request.json().catch(() => ({}))
  const action = String(body?.action ?? '')

  const service = getServiceClient()
  const denied = await requireDebitNoteAccess(service, user.id)
  if (denied) return denied

  const { data: entry, error: loadError } = await service.from('jo_debit_note_followups').select('*').eq('id', id).maybeSingle()
  if (loadError) return NextResponse.json({ error: loadError.message }, { status: 500 })
  if (!entry) return NextResponse.json({ error: 'Entry not found.' }, { status: 404 })

  const { data: profile } = await service.from('profiles').select('name').eq('id', user.id).maybeSingle()
  const userName = profile?.name || user.email || null

  let rpcName: string
  let rpcArgs: Record<string, unknown>

  if (action === 'save_remarks') {
    if (entry.status !== 'Debit Note Required') {
      return NextResponse.json({ error: 'This entry is already marked Debit Note Sent. Use Correct Sent Details to change its remarks.' }, { status: 409 })
    }
    rpcName = 'jo_debit_followup_save_remarks'
    rpcArgs = { p_id: id, p_remarks: String(body?.remarks ?? ''), p_user_id: user.id, p_user_name: userName }
  } else if (action === 'mark_sent') {
    if (entry.status === 'Debit Note Required') {
      const sentDate = String(body?.sent_date ?? '').trim()
      const err = dateError(sentDate, entry.qc_rejection_date ?? null)
      if (err) return NextResponse.json({ error: err }, { status: 400 })
      rpcName = 'jo_debit_followup_mark_sent'
      rpcArgs = { p_id: id, p_sent_date: sentDate, p_user_id: user.id, p_user_name: userName }
    } else {
      return NextResponse.json({ ok: true, already_sent: true })
    }
  } else if (action === 'correct_sent') {
    if (entry.status !== 'Debit Note Sent') {
      return NextResponse.json({ error: 'Only a Debit Note Sent entry can be corrected here.' }, { status: 409 })
    }
    const reason = String(body?.reason ?? '').trim()
    if (!reason) return NextResponse.json({ error: 'Enter the Reason for the correction.' }, { status: 400 })
    const sentDate = String(body?.sent_date ?? '').trim()
    const err = dateError(sentDate, entry.qc_rejection_date ?? null)
    if (err) return NextResponse.json({ error: err }, { status: 400 })
    rpcName = 'jo_debit_followup_correct_sent'
    rpcArgs = {
      p_id: id,
      p_sent_date: sentDate,
      p_remarks: String(body?.remarks ?? ''),
      p_reason: reason,
      p_user_id: user.id,
      p_user_name: userName,
    }
  } else {
    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
  }

  const { data, error: rpcError } = await service.rpc(rpcName, rpcArgs)
  if (rpcError) {
    const missing = rpcError.code === 'PGRST202' || rpcError.code === '42883' || /could not find the function/i.test(rpcError.message)
    return NextResponse.json({ error: missing ? SETUP_HINT : rpcError.message }, { status: missing ? 500 : 409 })
  }
  return NextResponse.json({ ok: true, ...(data as Record<string, unknown>) })
}
