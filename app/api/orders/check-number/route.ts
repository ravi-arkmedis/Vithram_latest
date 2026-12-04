import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { findOcNumberClash } from '@/lib/oc-number'

// GET /api/orders/check-number?number=ABC-1  — read-only duplicate warning for Manual OC Numbers.
// Final enforcement still happens in POST /api/orders.
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const number = (request.nextUrl.searchParams.get('number') ?? '').trim()
  if (!number) return NextResponse.json({ exists: false })

  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
  const { clash, error } = await findOcNumberClash(service, number)
  if (error) return NextResponse.json({ error }, { status: 500 })
  return NextResponse.json({ exists: clash })
}
