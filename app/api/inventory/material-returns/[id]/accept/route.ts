import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { requireStoresAccess } from '@/lib/stores/access'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// POST /api/inventory/material-returns/[id]/accept — Stores accepts a submitted return.
// Reserved decreases and Available increases; Current Stock is unchanged. Accepting twice is a no-op.
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params

  const service = getServiceClient()
  const denied = await requireStoresAccess(service, user.id)
  if (denied) return denied
  const { data: profile } = await service.from('profiles').select('name').eq('id', user.id).maybeSingle()
  const userName = profile?.name || user.email || null

  const { data, error } = await service.rpc('wo_material_return_accept', {
    p_return_id: id,
    p_user_id: user.id,
    p_user_name: userName,
  })

  if (error) {
    const missingFn = /wo_material_return_accept|could not find the function/i.test(error.message)
    return NextResponse.json(
      {
        error: missingFn
          ? 'Inventory database update is pending: run scripts/158_inventory_stock_sources_and_wo_handover.sql in Supabase first.'
          : error.message,
      },
      { status: missingFn ? 500 : 409 },
    )
  }

  return NextResponse.json({ ok: true, return: data })
}
