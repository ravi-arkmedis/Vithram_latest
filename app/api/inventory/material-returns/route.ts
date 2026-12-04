import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// POST /api/inventory/material-returns — Production submits an unused-material return against
// an existing issue. Submitting changes no stock: the quantity stays Reserved until Stores accepts it.
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  const issueId = typeof body?.issue_id === 'string' ? body.issue_id : ''
  const requestKey = typeof body?.request_key === 'string' ? body.request_key.trim() : ''
  const quantity = Number(body?.quantity)

  if (!issueId || !requestKey) {
    return NextResponse.json({ error: 'issue_id and request_key are required.' }, { status: 400 })
  }
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return NextResponse.json({ error: 'quantity must be greater than zero.' }, { status: 400 })
  }

  const service = getServiceClient()
  const { data: profile } = await service.from('profiles').select('name').eq('id', user.id).maybeSingle()
  const userName = profile?.name || user.email || null

  const { data, error } = await service.rpc('wo_material_return_submit', {
    p_issue_id: issueId,
    p_qty: quantity,
    p_request_key: requestKey,
    p_user_id: user.id,
    p_user_name: userName,
  })

  if (error) {
    const missingFn = /wo_material_return_submit|could not find the function/i.test(error.message)
    return NextResponse.json(
      {
        error: missingFn
          ? 'Inventory database update is pending: run scripts/158_inventory_stock_sources_and_wo_handover.sql in Supabase first.'
          : error.message,
      },
      { status: missingFn ? 500 : 409 },
    )
  }

  return NextResponse.json({ ok: true, return: data }, { status: 201 })
}
