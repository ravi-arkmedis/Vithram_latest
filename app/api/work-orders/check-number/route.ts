import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { findWoNumberClash } from '@/lib/work-order-header'

// GET /api/work-orders/check-number?number=WO-1  — read-only duplicate warning for Manual WO numbers.
// Final enforcement still happens in POST /api/work-orders.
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
  const { clash, error } = await findWoNumberClash(service, number)
  if (error) return NextResponse.json({ error }, { status: 500 })
  return NextResponse.json({ exists: clash })
}
