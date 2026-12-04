import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { requireStoresAccess } from '@/lib/stores/access'
import { loadProductionReturns } from '@/lib/stores/production-returns'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// POST /api/stores/receiving/production-returns/[returnId]/confirm — Stores confirms physical receipt of ONE saved return.
// No body is read: the quantity, date, issue and source all come from the saved return, so nothing can be edited or partially accepted
// here. The database function rechecks status, connections and quantity in one locked transaction and saves the acceptance, the
// reservation release and the Stock History event together, or nothing. A repeat call returns the saved result and posts nothing.
export async function POST(_req: Request, { params }: { params: Promise<{ returnId: string }> }) {
  const { returnId } = await params
  if (!UUID.test(returnId)) return NextResponse.json({ error: 'Invalid return.' }, { status: 400 })

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const denied = await requireStoresAccess(service, user.id)
  if (denied) return denied

  const { data: profile, error: profileError } = await service.from('profiles').select('name').eq('id', user.id).maybeSingle()
  if (profileError) {
    return NextResponse.json({ error: 'The accepting user could not be identified. Nothing was changed.' }, { status: 500 })
  }
  const userName = profile?.name || user.email || null

  const { data, error } = await service.rpc('stores_accept_production_return', {
    p_return_id: returnId,
    p_user_id: user.id,
    p_user_name: userName,
  })

  if (error) {
    if (/stores_accept_production_return|could not find the function/i.test(error.message)) {
      return NextResponse.json(
        { error: 'Confirm Receipt needs database script 170 to be run first (scripts/170_stores_confirm_production_return.sql).' },
        { status: 500 },
      )
    }
    const code = /^(NOT_FOUND|STATUS|CONNECTION|QUANTITY):\s*/.exec(error.message)?.[1] ?? null
    const message = error.message.replace(/^(NOT_FOUND|STATUS|CONNECTION|QUANTITY):\s*/, '')
    const status = code === 'NOT_FOUND' ? 404 : code ? 409 : 500
    return NextResponse.json({ error: message, code }, { status })
  }

  // The acceptance is already saved at this point. If the re-read fails, say so instead of reporting a failed save.
  try {
    const [row] = await loadProductionReturns(service, returnId)
    return NextResponse.json({ ok: true, already_accepted: data?.already_accepted === true, return: row ?? null })
  } catch {
    return NextResponse.json({ ok: true, already_accepted: data?.already_accepted === true, return: null })
  }
}
