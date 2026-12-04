import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

// Fields the "Investigation + Action" / "Customer Communication Timeline"
// checklist toggles on the Customer Complaints page are allowed to write.
// These are additive columns (scripts/049_complaints_investigation_communication_fields.sql)
// with no other write path, unlike e.g. initial_containment_action or
// target_closure_date which are captured on the complaint creation form —
// intentionally NOT included here so this endpoint can never clobber that data.
const ALLOWED_FIELDS = new Set([
  'root_cause_category',
  'initial_findings',
  'corrective_action',
  'preventive_action',
  'acknowledgement_sent_at',
  'investigation_started_at',
  'interim_update_sent_at',
  'resolution_sent_at',
  'customer_closure_confirmed_at',
])

// PATCH /api/complaints/[id] — toggle a single checklist field on a complaint
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json()

  const update: Record<string, string | null> = {}
  for (const [key, value] of Object.entries(body)) {
    if (!ALLOWED_FIELDS.has(key)) {
      return NextResponse.json({ error: `Field "${key}" is not editable` }, { status: 400 })
    }
    if (value !== null && typeof value !== 'string') {
      return NextResponse.json({ error: `Field "${key}" must be a string or null` }, { status: 400 })
    }
    update[key] = value
  }

  if (Object.keys(update).length === 0) {
    return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 })
  }

  const { data, error } = await supabase
    .from('customer_complaints')
    .update(update)
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ complaint: data })
}
