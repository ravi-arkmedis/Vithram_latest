import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

// GET /api/sales-quotations/[id]/history
// [id] may be any version of a quotation; returns the history log and the
// list of saved versions for the whole quotation group.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: current, error: currentError } = await supabase
    .from('sales_quotations')
    .select('id, root_id, sq_number')
    .eq('id', id)
    .maybeSingle()
  if (currentError) return NextResponse.json({ error: currentError.message }, { status: 500 })
  if (!current) return NextResponse.json({ error: 'Sales quotation not found' }, { status: 404 })

  const rootId: string = current.root_id ?? current.id

  const [historyRes, versionsRes] = await Promise.all([
    supabase
      .from('sales_quotation_history')
      .select('*')
      .eq('root_id', rootId)
      .order('created_at', { ascending: false }),
    supabase
      .from('sales_quotations')
      .select('id, sq_number, amendment, sq_date, created_at, is_latest')
      .or(`id.eq.${rootId},root_id.eq.${rootId}`)
      .order('created_at', { ascending: false }),
  ])

  if (historyRes.error) return NextResponse.json({ error: historyRes.error.message }, { status: 500 })
  if (versionsRes.error) return NextResponse.json({ error: versionsRes.error.message }, { status: 500 })

  return NextResponse.json({
    sqNumber: current.sq_number,
    history: historyRes.data ?? [],
    versions: versionsRes.data ?? [],
  })
}
