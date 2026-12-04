import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { hasMasterDataAccess } from '@/lib/master-data-access'

async function isOwner(supabase: Awaited<ReturnType<typeof createClient>>, userId: string) {
  const { data } = await supabase.from('profiles').select('role').eq('id', userId).single()
  return data?.role === 'owner' || (await hasMasterDataAccess(supabase, userId))
}

// GET /api/payment-terms — all authenticated users can list the master
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data, error } = await supabase
    .from('payment_terms_master')
    .select('*')
    .order('name', { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ paymentTerms: data ?? [] })
}

// POST /api/payment-terms — owner only
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!(await isOwner(supabase, user.id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await request.json()
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (!name) return NextResponse.json({ error: 'Payment term text is required.' }, { status: 400 })

  const { data, error } = await supabase
    .from('payment_terms_master')
    .insert({ name, status: 'active', created_by: user.id })
    .select()
    .single()

  if (error) {
    const message = error.code === '23505' ? 'This payment term already exists.' : error.message
    return NextResponse.json({ error: message }, { status: error.code === '23505' ? 409 : 500 })
  }
  return NextResponse.json({ paymentTerm: data }, { status: 201 })
}
