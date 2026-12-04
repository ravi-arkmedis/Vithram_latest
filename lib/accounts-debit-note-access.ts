import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'

export const DEBIT_NOTES_SCREEN_KEY = '/dashboard/accounts/debit-notes'

/**
 * Debit Note Follow-up access: owners, the Accounts role, or anyone the owner assigned the Debit Notes screen.
 * Returns a 401/403/500 response when access is not allowed, otherwise null.
 */
export async function requireDebitNoteAccess(service: SupabaseClient, userId: string): Promise<NextResponse | null> {
  const { data: profile, error: profileError } = await service.from('profiles').select('role').eq('id', userId).maybeSingle()
  if (profileError) return NextResponse.json({ error: 'Unable to verify Debit Notes access.' }, { status: 500 })
  if (profile?.role === 'owner' || profile?.role === 'accounts') return null

  const { data: assigned, error } = await service
    .from('user_screen_access')
    .select('screen_key')
    .eq('user_id', userId)
    .eq('screen_key', DEBIT_NOTES_SCREEN_KEY)
    .maybeSingle()
  if (error) return NextResponse.json({ error: 'Unable to verify Debit Notes access.' }, { status: 500 })
  if (assigned) return null
  return NextResponse.json({ error: 'You do not have Debit Notes screen access.' }, { status: 403 })
}
