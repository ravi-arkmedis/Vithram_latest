import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'

// GET /api/orders/customized-configs?q=...      search by Item ID or Description
// GET /api/orders/customized-configs?exact=ID   case-insensitive exact Item ID lookup
// Read-only. Configurations are only ever created by the OC create flow
// (POST /api/orders) and are never modified afterwards.

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`)
}

export async function GET(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const params = new URL(request.url).searchParams
  const exact = (params.get('exact') ?? '').trim()
  const q = (params.get('q') ?? '').trim()

  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )

  let query = service
    .from('customized_item_configs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(20)

  if (exact) {
    query = query.ilike('customized_item_id', escapeLike(exact))
  } else if (q) {
    const term = escapeLike(q).replace(/[,()]/g, ' ')
    query = query.or(`customized_item_id.ilike.%${term}%,description.ilike.%${term}%`)
  }

  const { data, error } = await query
  if (error) {
    // Table not created yet (SQL not run) — behave as "no saved configurations".
    if (error.code === '42P01' || error.code === 'PGRST205') {
      return NextResponse.json({ configs: [], unavailable: true })
    }
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ configs: data ?? [] })
}
