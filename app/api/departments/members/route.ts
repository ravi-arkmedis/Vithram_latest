import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/departments/members?department=sales
// Returns all profiles whose department matches. Accessible to all authenticated users.
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const department = searchParams.get('department')

  if (!department) {
    return NextResponse.json({ error: 'department query param required' }, { status: 400 })
  }

  const service = getServiceClient()
  // Match slug ("sales") against stored display names ("Sales", "Sales / OC")
  const slug = department.toLowerCase().replace(/_/g, ' ')
  const { data, error } = await service
    .from('profiles')
    .select('id, name, email, role, department')
    .ilike('department', `%${slug}%`)
    .order('name', { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ members: data ?? [] })
}
