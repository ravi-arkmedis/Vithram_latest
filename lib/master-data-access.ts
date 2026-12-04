import { createClient as createServiceClient } from '@supabase/supabase-js'

export const MASTER_DATA_SCREEN_KEY = '/dashboard/master-data'

// Owners always have access. Any other user has access only when an owner has
// assigned them the Master Data screen in Admin > Screen Access.
// The assignment is read with the service client (same as /api/screen-access,
// which feeds the sidebar) so the result never depends on the caller's RLS.
// The `client` argument is kept so existing callers don't change.
// eslint-disable-next-line @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any
export async function hasMasterDataAccess(_client: any, userId: string): Promise<boolean> {
  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
  const { data } = await service
    .from('user_screen_access')
    .select('screen_key')
    .eq('user_id', userId)
    .eq('screen_key', MASTER_DATA_SCREEN_KEY)
    .limit(1)
  return Array.isArray(data) && data.length > 0
}
