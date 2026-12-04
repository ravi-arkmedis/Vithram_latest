import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { DIRECT_SOURCE, buildPoContent, isValidSourceType, validateManualItems } from '@/lib/purchase-orders'
import { logPoHistory, validateTerms } from '@/lib/po-history'
import { DELIVERY_STATUSES, getDeliveryStatusByPo, type DeliveryStatus } from '@/lib/po-delivery'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/purchase-orders — list all purchase orders
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const status   = searchParams.get('status')
  const search   = searchParams.get('search')
  const page     = Math.max(1, parseInt(searchParams.get('page') ?? '1'))
  const pageSize = Math.min(100, parseInt(searchParams.get('page_size') ?? '20'))

  const deliveryParam = searchParams.get('delivery_status')
  const deliveryFilter = DELIVERY_STATUSES.includes(deliveryParam as DeliveryStatus)
    ? (deliveryParam as DeliveryStatus)
    : null

  const service = getServiceClient()
  // Delivery Status is calculated from receipts, so when it is filtered the matching POs are
  // selected first and the page is cut afterwards.
  let query = service
    .from('purchase_orders')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(deliveryFilter ? 0 : (page - 1) * pageSize, deliveryFilter ? 999 : page * pageSize - 1)

  if (status && status !== 'all') query = query.eq('status', status)
  if (search) query = query.or(`po_number.ilike.%${search}%,component_name.ilike.%${search}%,supplier_name.ilike.%${search}%`)

  const { data, error, count } = await query
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  let pos = data ?? []
  let totalCount = count ?? 0

  let deliveryByPo = new Map<string, DeliveryStatus>()
  try {
    deliveryByPo = await getDeliveryStatusByPo(service, pos)
  } catch (e: any) {
    if (deliveryFilter) {
      return NextResponse.json({ error: e.message ?? 'Could not calculate delivery status' }, { status: 500 })
    }
  }
  if (deliveryFilter) {
    const matching = pos.filter((p: any) => deliveryByPo.get(p.id) === deliveryFilter)
    totalCount = matching.length
    pos = matching.slice((page - 1) * pageSize, page * pageSize)
  }
  const poIds = pos.map((p: any) => p.id)

  // Open amendment drafts and archived (superseded) versions are listed as their own lines next to
  // the PO they belong to. They are read-only additions: `total` still counts purchase orders only,
  // and a failed lookup (e.g. tables not created yet) simply leaves the list as it was.
  const draftsByPo = new Map<string, any>()
  const versionsByPo = new Map<string, any[]>()
  if (poIds.length > 0) {
    const [{ data: drafts }, { data: versions }] = await Promise.all([
      service.from('purchase_order_amendments').select('*').in('po_id', poIds).eq('status', 'Draft'),
      service.from('purchase_order_versions').select('id, po_id, amendment_no, snapshot, released_at').in('po_id', poIds),
    ])
    for (const d of drafts ?? []) draftsByPo.set(d.po_id, d)
    for (const v of versions ?? []) {
      const list = versionsByPo.get(v.po_id) ?? []
      list.push(v)
      versionsByPo.set(v.po_id, list)
    }
  }

  const rows: any[] = []
  for (const po of pos as any[]) {
    const draft = draftsByPo.get(po.id)
    if (draft) {
      rows.push({
        ...po,
        ...(draft.content ?? {}),
        id: po.id,
        po_number: po.po_number,
        status: 'Draft',
        amendment_no: draft.amendment_no,
        row_kind: 'amendment_draft',
        row_key: `${po.id}:draft:${draft.id}`,
      })
    }
    rows.push({ ...po, delivery_status: deliveryByPo.get(po.id) ?? null, row_kind: 'active', row_key: po.id })
    const versions = (versionsByPo.get(po.id) ?? []).sort((a, b) => b.amendment_no - a.amendment_no)
    for (const v of versions) {
      rows.push({
        ...(v.snapshot ?? {}),
        id: po.id,
        po_number: po.po_number,
        amendment_no: v.amendment_no,
        row_kind: 'archived',
        row_key: `${po.id}:v${v.amendment_no}`,
      })
    }
  }

  return NextResponse.json({ purchaseOrders: rows, total: totalCount, page, pageSize })
}

// POST /api/purchase-orders — create a new purchase order
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const service = getServiceClient()

  if (body.source_type === 'Customer Shortage' && (body.selected_shortage_need_ids ?? []).some((id: unknown) => typeof id !== 'string')) return NextResponse.json({ error: 'Invalid shortage source reference.' }, {status:400})
  if (body.source_type && !isValidSourceType(body.source_type)) {
    return NextResponse.json({ error: `Invalid source type: ${body.source_type}` }, { status: 400 })
  }
  if (!body.po_date) {
    return NextResponse.json({ error: 'PO Date is required.' }, { status: 400 })
  }
  const termsError = validateTerms(body)
  if (termsError) return NextResponse.json({ error: termsError }, { status: 400 })
  try {
    const itemError = await validateManualItems(service, { ...body, source_type: body.source_type || DIRECT_SOURCE }, false)
    if (itemError) return NextResponse.json({ error: itemError }, { status: 400 })
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? 'Could not verify items' }, { status: 500 })
  }

  // Manual PO number (optional). Left empty, the database trigger generates PO-YYYY-NNNNN as before.
  let manualPoNumber = ''
  if (typeof body.po_number === 'string' && body.po_number.trim()) {
    manualPoNumber = body.po_number.trim()
    if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,39}$/.test(manualPoNumber)) {
      return NextResponse.json(
        { error: 'Manual PO No. must be 1-40 characters: letters, numbers, and . _ / - only.' },
        { status: 400 },
      )
    }
    // PO-YYYY-... is reserved for automatic numbering (the generator reads the sequence from it).
    if (/^PO-\d{4}-/i.test(manualPoNumber)) {
      return NextResponse.json(
        { error: 'The PO-YYYY- prefix is reserved for automatic numbering. Use a different manual PO No.' },
        { status: 400 },
      )
    }
    const { data: existing, error: dupError } = await service
      .from('purchase_orders')
      .select('id')
      .ilike('po_number', manualPoNumber.replace(/[\\%_]/g, m => `\\${m}`))
      .limit(1)
    if (dupError) return NextResponse.json({ error: dupError.message }, { status: 500 })
    if (existing && existing.length > 0) {
      return NextResponse.json({ error: `PO No. ${manualPoNumber} already exists.` }, { status: 409 })
    }
  }

  // New POs always start as Draft; release happens only through /[id]/release.
  const { data, error } = await service
    .from('purchase_orders')
    .insert({
      po_number: manualPoNumber,   // empty -> trigger fills
      status:    'Draft',
      ...buildPoContent(body),
      created_by: user.id,
      updated_by: user.id,
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await logPoHistory(service, {
    poId: data.id,
    userId: user.id,
    action: 'PO Created',
    remarks: `Purchase order ${data.po_number} created as Draft.`,
    amendmentNo: 0,
  })
  return NextResponse.json({ purchaseOrder: data, po_number: data.po_number })
}

// PATCH /api/purchase-orders — update a purchase order
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.id) return NextResponse.json({ error: 'id is required' }, { status: 400 })

  if (body.source_type === 'Customer Shortage' && (body.selected_shortage_need_ids ?? []).some((id: unknown) => typeof id !== 'string')) return NextResponse.json({ error: 'Invalid shortage source reference.' }, {status:400})
  if (body.source_type && !isValidSourceType(body.source_type)) {
    return NextResponse.json({ error: `Invalid source type: ${body.source_type}` }, { status: 400 })
  }
  if (!body.po_date) {
    return NextResponse.json({ error: 'PO Date is required.' }, { status: 400 })
  }

  const termsError = validateTerms(body)
  if (termsError) return NextResponse.json({ error: termsError }, { status: 400 })

  const service = getServiceClient()

  try {
    const itemError = await validateManualItems(service, { ...body, source_type: body.source_type || DIRECT_SOURCE }, false)
    if (itemError) return NextResponse.json({ error: itemError }, { status: 400 })
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? 'Could not verify items' }, { status: 500 })
  }

  // Content can only be edited while the PO is a Draft. The status condition is part of the
  // UPDATE itself, so a stale form saved after release matches no row and is rejected.
  const { data, error } = await service
    .from('purchase_orders')
    .update({ ...buildPoContent(body, true), updated_by: user.id })
    .eq('id', body.id)
    .eq('status', 'Draft')
    .select()
    .maybeSingle()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) {
    return NextResponse.json(
      { error: 'This purchase order is no longer a Draft and can no longer be edited. Reload to see its current state.' },
      { status: 409 },
    )
  }
  // A save made only as the first step of a release is not a separate "Saved Draft" event.
  if (new URL(request.url).searchParams.get('history') !== 'skip') {
    await logPoHistory(service, {
      poId: data.id,
      userId: user.id,
      action: 'Saved Draft',
      remarks: 'PO saved as draft.',
      amendmentNo: 0,
    })
  }
  return NextResponse.json({ purchaseOrder: data })
}
