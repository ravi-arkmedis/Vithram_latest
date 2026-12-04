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

// GET /api/inventory/material-issues — read-only list of Stores-confirmed handovers, newest first,
// with the receipt source each came from and its accepted / pending returns. Nothing is written.
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = getServiceClient()
  const denied = await requireStoresAccess(service, user.id)
  if (denied) return denied

  const { data: issues, error } = await service
    .from('inventory_material_issues')
    .select('*')
    .order('confirmed_at', { ascending: false })
    .limit(300)

  if (error) {
    const pending = /inventory_material_issues|does not exist|schema cache/i.test(error.message)
    return NextResponse.json(
      {
        error: pending
          ? 'Inventory database update is pending: run scripts/158_inventory_stock_sources_and_wo_handover.sql in Supabase first.'
          : error.message,
      },
      { status: 500 },
    )
  }

  const rows = issues ?? []
  if (rows.length === 0) return NextResponse.json({ issues: [] })

  const issueIds = rows.map(r => r.id)
  const sourceIds = Array.from(new Set(rows.map(r => r.stock_source_id)))
  const itemIds = Array.from(new Set(rows.map(r => r.inventory_item_id)))

  const [returnsRes, sourcesRes, itemsRes] = await Promise.all([
    service.from('inventory_material_returns').select('*').in('issue_id', issueIds).order('submitted_at', { ascending: true }),
    service.from('inventory_stock_sources').select('id, grn_number, receipt_date, supplier_name, heat_no').in('id', sourceIds),
    service.from('inventory_items').select('id, item_code, item_name').in('id', itemIds),
  ])
  const firstError = returnsRes.error || sourcesRes.error || itemsRes.error
  if (firstError) return NextResponse.json({ error: firstError.message }, { status: 500 })

  const sourceById = new Map((sourcesRes.data ?? []).map(s => [s.id, s]))
  const itemById = new Map((itemsRes.data ?? []).map(i => [i.id, i]))
  const returnsByIssue = new Map<string, any[]>()
  for (const r of returnsRes.data ?? []) {
    const list = returnsByIssue.get(r.issue_id) ?? []
    list.push(r)
    returnsByIssue.set(r.issue_id, list)
  }

  const result = rows.map(issue => {
    const returns = returnsByIssue.get(issue.id) ?? []
    const accepted = returns.filter(r => r.status === 'Accepted').reduce((s, r) => s + Number(r.quantity), 0)
    // A return sent back for correction is still pending: its quantity stays protected, never free to return or dispatch again.
    const pending = returns
      .filter(r => r.status === 'Submitted' || r.status === 'Sent Back for Correction')
      .reduce((s, r) => s + Number(r.quantity), 0)
    const issued = Number(issue.quantity)
    return {
      ...issue,
      item_code: itemById.get(issue.inventory_item_id)?.item_code ?? null,
      item_name: itemById.get(issue.inventory_item_id)?.item_name ?? null,
      source: sourceById.get(issue.stock_source_id) ?? null,
      accepted_return_qty: Math.round(accepted * 1000) / 1000,
      pending_return_qty: Math.round(pending * 1000) / 1000,
      outstanding_reserved_qty: Math.round((issued - accepted) * 1000) / 1000,
      returnable_qty: Math.round((issued - accepted - pending) * 1000) / 1000,
      returns,
    }
  })

  return NextResponse.json({ issues: result })
}

// POST /api/inventory/material-issues — Stores confirms a handover of stock from one receipt
// source to one Work Order. Current Stock does not change; Reserved goes up, Available goes down.
// Retrying with the same request_key never posts twice.
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  const stockSourceId = typeof body?.stock_source_id === 'string' ? body.stock_source_id : ''
  const workOrderId = typeof body?.work_order_id === 'string' ? body.work_order_id : ''
  const requestKey = typeof body?.request_key === 'string' ? body.request_key.trim() : ''
  const quantity = Number(body?.quantity)

  if (!stockSourceId || !workOrderId || !requestKey) {
    return NextResponse.json(
      { error: 'stock_source_id, work_order_id and request_key are required.' },
      { status: 400 },
    )
  }
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return NextResponse.json({ error: 'quantity must be greater than zero.' }, { status: 400 })
  }

  const service = getServiceClient()
  const denied = await requireStoresAccess(service, user.id)
  if (denied) return denied
  const { data: profile } = await service.from('profiles').select('name').eq('id', user.id).maybeSingle()
  const userName = profile?.name || user.email || null

  const { data, error } = await service.rpc('wo_material_issue_confirm', {
    p_stock_source_id: stockSourceId,
    p_work_order_id: workOrderId,
    p_qty: quantity,
    p_request_key: requestKey,
    p_user_id: user.id,
    p_user_name: userName,
  })

  if (error) {
    const missingFn = /wo_material_issue_confirm|could not find the function/i.test(error.message)
    return NextResponse.json(
      {
        error: missingFn
          ? 'Inventory database update is pending: run scripts/158_inventory_stock_sources_and_wo_handover.sql in Supabase first.'
          : error.message,
      },
      { status: missingFn ? 500 : 409 },
    )
  }

  return NextResponse.json({ ok: true, issue: data })
}
