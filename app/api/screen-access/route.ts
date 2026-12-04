import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/screen-access — returns the screen keys assigned to the currently
// logged-in user. Used by the sidebar to decide which links to show.
// Returns an empty array (never an error to the caller) if the migration
// hasn't been run yet or the user has no assignments, so this can never
// break the sidebar for existing users.
export async function GET() {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ screens: [] })

    const service = getServiceClient()
    const { data, error } = await service
      .from('user_screen_access')
      .select('screen_key')
      .eq('user_id', user.id)

    if (error) return NextResponse.json({ screens: [] })
    return NextResponse.json({ screens: (data ?? []).map((r) => r.screen_key) })
  } catch {
    return NextResponse.json({ screens: [] })
  }
}
