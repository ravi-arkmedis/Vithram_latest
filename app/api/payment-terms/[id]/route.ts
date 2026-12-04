import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { hasMasterDataAccess } from '@/lib/master-data-access'

async function authorise() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { supabase, error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  const { data } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (data?.role !== 'owner' && !(await hasMasterDataAccess(supabase, user.id))) return { supabase, error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  return { supabase, error: null }
}

// PATCH /api/payment-terms/[id] — owner only (rename and/or activate/deactivate)
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { supabase, error: authError } = await authorise()
  if (authError) return authError

  const body = await request.json()
  const update: Record<string, string> = {}
  if (typeof body.name === 'string') {
    const name = body.name.trim()
    if (!name) return NextResponse.json({ error: 'Payment term text is required.' }, { status: 400 })
    update.name = name
  }
  if (body.status === 'active' || body.status === 'inactive') update.status = body.status
  if (Object.keys(update).length === 0) {
    return NextResponse.json({ error: 'Nothing to update.' }, { status: 400 })
  }

  const { data, error } = await supabase.from('payment_terms_master').update(update).eq('id', id).select().single()
  if (error) {
    const message = error.code === '23505' ? 'This payment term already exists.' : error.message
    return NextResponse.json({ error: message }, { status: error.code === '23505' ? 409 : 500 })
  }
  return NextResponse.json({ paymentTerm: data })
}

// DELETE /api/payment-terms/[id] — owner only. Saved quotations keep their
// own copy of the text, so deleting a master entry never changes them.
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { supabase, error: authError } = await authorise()
  if (authError) return authError

  const { error } = await supabase.from('payment_terms_master').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
