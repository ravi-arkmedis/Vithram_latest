import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

async function verifyOwner(userId: string) {
  const service = getServiceClient()
  const { data } = await service
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .single()
  return data?.role === 'owner'
}

// GET /api/admin/screen-access — list every user's screen assignments (owner only)
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const isOwner = await verifyOwner(user.id)
  if (!isOwner) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const service = getServiceClient()
  const { data, error } = await service
    .from('user_screen_access')
    .select('user_id, screen_key')

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ access: data })
}

// POST /api/admin/screen-access — replace the full set of assigned screens for a user
// Body: { userId: string, screenKeys: string[] }
// Passing an empty screenKeys[] clears all restrictions, returning that user
// to default role-based sidebar access.
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const isOwner = await verifyOwner(user.id)
  if (!isOwner) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  try {
    const body = await request.json()
    const { userId, screenKeys } = body

    if (!userId || !Array.isArray(screenKeys)) {
      return NextResponse.json({ error: 'userId and screenKeys[] are required' }, { status: 400 })
    }

    const service = getServiceClient()

    const { error: deleteError } = await service
      .from('user_screen_access')
      .delete()
      .eq('user_id', userId)

    if (deleteError) return NextResponse.json({ error: deleteError.message }, { status: 500 })

    if (screenKeys.length > 0) {
      const rows = screenKeys.map((key: string) => ({ user_id: userId, screen_key: key }))
      const { error: insertError } = await service
        .from('user_screen_access')
        .insert(rows)

      if (insertError) return NextResponse.json({ error: insertError.message }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save screen access.' },
      { status: 500 },
    )
  }
}
