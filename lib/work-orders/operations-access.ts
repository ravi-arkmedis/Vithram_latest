import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'

export const WO_OPERATIONS_SCREEN_KEY = '/dashboard/work-order-operations'

export const WO_OPERATIONS_ACCESS_DENIED = 'You do not have Work Order Operations screen access.'

/**
 * Same rule the existing screen-access system applies to page navigation (lib/supabase/proxy.ts) and that
 * lib/stores/access.ts applies for Stores: owners are never restricted, a user with no assigned screens is
 * unrestricted, and a restricted user needs the Work Order Operations screen assigned. A Stores or any other
 * screen grant does not count. A lookup failure denies the read rather than allowing it.
 */
export async function hasWorkOrderOperationsAccess(
  service: SupabaseClient,
  userId: string,
): Promise<{ allowed: boolean; failed?: string }> {
  const { data: rows, error } = await service.from('user_screen_access').select('screen_key').eq('user_id', userId)
  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205') return { allowed: true }
    return { allowed: false, failed: error.message }
  }
  if (!rows || rows.length === 0) return { allowed: true }

  const { data: profile, error: profileError } = await service.from('profiles').select('role').eq('id', userId).maybeSingle()
  if (profileError) return { allowed: false, failed: profileError.message }
  if (profile?.role === 'owner') return { allowed: true }

  const assigned = rows.map(r => r.screen_key as string)
  return { allowed: assigned.includes(WO_OPERATIONS_SCREEN_KEY) }
}

/** Returns a 403 (or 500 on lookup failure) response when the user lacks Work Order Operations access, otherwise null. */
export async function requireWorkOrderOperationsAccess(service: SupabaseClient, userId: string): Promise<NextResponse | null> {
  const result = await hasWorkOrderOperationsAccess(service, userId)
  if (result.allowed) return null
  if (result.failed) {
    return NextResponse.json({ error: 'Unable to verify Work Order Operations access.' }, { status: 500 })
  }
  return NextResponse.json({ error: WO_OPERATIONS_ACCESS_DENIED }, { status: 403 })
}
