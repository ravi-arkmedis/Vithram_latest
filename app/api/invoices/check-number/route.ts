import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import { getInvoiceServiceClient, findInvoiceNumberClash } from '@/lib/invoice-server'

// GET /api/invoices/check-number?number=ABC-1[&excludeId=...] — read-only duplicate warning.
// Final enforcement still happens when the Invoice is created.
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const number = (request.nextUrl.searchParams.get('number') ?? '').trim()
  if (!number) return NextResponse.json({ exists: false })
  const excludeId = request.nextUrl.searchParams.get('excludeId') ?? undefined

  const { clash, error } = await findInvoiceNumberClash(getInvoiceServiceClient(), number, excludeId)
  if (error) return NextResponse.json({ exists: false, warning: error })
  return NextResponse.json({ exists: clash })
}
