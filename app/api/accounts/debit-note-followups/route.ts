import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { requireDebitNoteAccess } from '@/lib/accounts-debit-note-access'

// GET /api/accounts/debit-note-followups?status=...&job_order_id=...
// Read-only list of source-linked Debit Note Follow-up entries created from saved QC Non-reusable results.
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const params = new URL(request.url).searchParams
  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )

  const denied = await requireDebitNoteAccess(service, user.id)
  if (denied) return denied

  let query = service.from('jo_debit_note_followups').select('*').order('created_at', { ascending: false })
  const status = params.get('status')
  if (status && status !== 'All') query = query.eq('status', status)
  const jobOrderId = params.get('job_order_id')
  if (jobOrderId) query = query.eq('job_order_id', jobOrderId)

  const { data, error } = await query
  if (error) {
    const setupMissing = /jo_debit_note_followups|does not exist|schema cache/i.test(error.message)
    return NextResponse.json(
      {
        rows: [],
        setupMissing,
        error: setupMissing
          ? 'Run scripts/192_qc_non_reusable_debit_note_followups.sql in Supabase first.'
          : error.message,
      },
      { status: setupMissing ? 200 : 500 },
    )
  }
  return NextResponse.json({ rows: data ?? [], setupMissing: false, error: null })
}
