import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'

export const STORES_SCREEN_KEY = '/dashboard/stores'

export const STORES_ACCESS_DENIED = 'You do not have Stores screen access.'

/**
 * Same rule the existing screen-access system applies to page navigation (lib/supabase/proxy.ts):
 * owners are never restricted, a user with no assigned screens is unrestricted, and a restricted user
 * needs the Stores screen assigned. Work Order, Quality or any other screen grant does not count.
 * A lookup failure denies the action rather than allowing it.
 */
export async function hasStoresAccess(service: SupabaseClient, userId: string): Promise<{ allowed: boolean; failed?: string }> {
  const { data: rows, error } = await service.from('user_screen_access').select('screen_key').eq('user_id', userId)
  if (error) {
    // Screen access has not been set up in this database, so nobody is restricted (matches the existing behaviour).
    if (error.code === '42P01' || error.code === 'PGRST205') return { allowed: true }
    return { allowed: false, failed: error.message }
  }
  if (!rows || rows.length === 0) return { allowed: true }

  const { data: profile, error: profileError } = await service.from('profiles').select('role').eq('id', userId).maybeSingle()
  if (profileError) return { allowed: false, failed: profileError.message }
  if (profile?.role === 'owner') return { allowed: true }

  const assigned = rows.map(r => r.screen_key as string)
  return { allowed: assigned.includes(STORES_SCREEN_KEY) }
}

/** Returns a 403 (or 500 on lookup failure) response when the user lacks Stores access, otherwise null. */
export async function requireStoresAccess(service: SupabaseClient, userId: string): Promise<NextResponse | null> {
  const result = await hasStoresAccess(service, userId)
  if (result.allowed) return null
  if (result.failed) {
    return NextResponse.json({ error: 'Unable to verify Stores access. Nothing was changed.' }, { status: 500 })
  }
  return NextResponse.json({ error: STORES_ACCESS_DENIED }, { status: 403 })
}
