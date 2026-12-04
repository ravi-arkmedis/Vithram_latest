import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

// Regenerating an existing order's BOM could overwrite a confirmed revision's
// frozen requirements. Phase 206 replaces regeneration with read-only Refresh.
export async function POST() {
  const session = await createClient()
  const { data: { user } } = await session.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return NextResponse.json({ error: 'Regenerate BOM is retired. Use Refresh to read current stock information. A confirmed OC line BOM cannot be regenerated or switched.' }, { status: 410 })
}
