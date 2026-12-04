import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/linkages — build live rows from work_orders, purchase_orders, job_orders
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const source_type    = searchParams.get('source_type')    // e.g. 'WO-Customer Order', 'WO-Min-Max', 'WO', 'PO', 'JO (In-House)', 'JO (Vendor)'
  const reference_type = searchParams.get('reference_type') // 'Work Order', 'Purchase Order', 'Job Order'
  const reference_no   = searchParams.get('reference_no')
  const component      = searchParams.get('component')
  const qc_status      = searchParams.get('qc_status')
  const date_from      = searchParams.get('date_from')
  const date_to        = searchParams.get('date_to')
  const page           = Math.max(1, parseInt(searchParams.get('page') ?? '1'))
  const pageSize       = Math.min(100, parseInt(searchParams.get('page_size') ?? '20'))

  const service = getServiceClient()

  // ── helpers ──────────────────────────────────────────────
  type LiveRow = {
    id: string; source_type: string; reference_type: string; reference_id: string
    reference_no: string; customer_order_no: string | null; component_code: string
    component_name: string; description: string; drawing_no: string | null
    uom: string; required_qty: number; produced_received_qty: number
    accepted_qty: number; rejected_qty: number; qc_status: string
    destination_type: string; current_location: string; current_status: string
    date: string; created_at: string; updated_at: string
  }

  const wantsWO = !source_type || source_type === 'All' || source_type.startsWith('WO') || reference_type === 'Work Order'
  const wantsPO = !source_type || source_type === 'All' || source_type === 'PO' || reference_type === 'Purchase Order'
  const wantsJO = !source_type || source_type === 'All' || source_type.startsWith('JO') || reference_type === 'Job Order'

  const allRows: LiveRow[] = []

  // ── 1. Work Orders (live — always reads fresh completed_qty / rejected_qty) ──
  if (wantsWO) {
    let q = service
      .from('work_orders')
      .select('id,wo_number,source_type,customer_order_no,component_code,component_name,drawing_no,revision_no,uom,work_order_qty,completed_qty,rejected_qty,qc_status,status,wo_date,created_at,updated_at')
      .not('wo_number', 'is', null)

    if (reference_no) q = q.ilike('wo_number', `%${reference_no}%`)
    if (component)    q = q.or(`component_code.ilike.%${component}%,component_name.ilike.%${component}%`)
    if (date_from)    q = q.gte('wo_date', date_from)
    if (date_to)      q = q.lte('wo_date', date_to)

    const { data: wos } = await q
    for (const wo of wos ?? []) {
      const st =
        wo.source_type === 'Customer Shortage' ? 'WO-Customer Order' :
        wo.source_type === 'Stock Order'        ? 'WO-Min-Max' : 'WO'
      if (source_type && source_type !== 'All' && st !== source_type) continue

      const completed = Number(wo.completed_qty ?? 0)
      const rejected  = Number(wo.rejected_qty  ?? 0)
      const accepted  = Math.max(0, completed - rejected)
      const derivedQC =
        wo.qc_status === 'Accepted'    ? 'Accepted'    :
        wo.qc_status === 'Rejected'    ? 'Rejected'    :
        wo.qc_status === 'In Progress' ? 'In Progress' : 'Pending'

      if (qc_status && qc_status !== 'All' && derivedQC !== qc_status) continue

      allRows.push({
        id: wo.id, source_type: st, reference_type: 'Work Order',
        reference_id: wo.id, reference_no: wo.wo_number,
        customer_order_no: wo.customer_order_no ?? null,
        component_code: wo.component_code ?? '', component_name: wo.component_name ?? '',
        description: wo.component_name ?? '', drawing_no: wo.drawing_no ?? null,
        uom: wo.uom ?? 'Nos',
        required_qty: Number(wo.work_order_qty ?? 0),
        produced_received_qty: completed,
        accepted_qty: accepted, rejected_qty: rejected,
        qc_status: derivedQC, destination_type: 'Stores', current_location: 'RM Stores',
        current_status:
          wo.status === 'Completed' ? 'Sent to Stores' :
          wo.status === 'In Process' ? 'In Production' : wo.status ?? '',
        date: wo.wo_date ?? wo.created_at?.split('T')[0] ?? '',
        created_at: wo.created_at, updated_at: wo.updated_at,
      })
    }
  }

  // ── 2. Purchase Orders (live) ─────────────────────────────
  if (wantsPO) {
    let q = service
      .from('purchase_orders')
      .select('id,po_number,component_code,component_name,uom,po_qty,received_qty,status,po_date,created_at,updated_at')
      .not('po_number', 'is', null)

    if (reference_no) q = q.ilike('po_number', `%${reference_no}%`)
    if (component)    q = q.or(`component_code.ilike.%${component}%,component_name.ilike.%${component}%`)
    if (date_from)    q = q.gte('po_date', date_from)
    if (date_to)      q = q.lte('po_date', date_to)

    const { data: pos } = await q
    for (const po of pos ?? []) {
      const received = Number(po.received_qty ?? 0)
      const derivedQC =
        po.status === 'Received'  ? 'Accepted' :
        po.status === 'Cancelled' ? 'Rejected' : 'Pending'

      if (qc_status && qc_status !== 'All' && derivedQC !== qc_status) continue

      allRows.push({
        id: po.id, source_type: 'PO', reference_type: 'Purchase Order',
        reference_id: po.id, reference_no: po.po_number,
        customer_order_no: null,
        component_code: po.component_code ?? '', component_name: po.component_name ?? '',
        description: po.component_name ?? '', drawing_no: null,
        uom: po.uom ?? 'Nos',
        required_qty: Number(po.po_qty ?? 0),
        produced_received_qty: received, accepted_qty: received, rejected_qty: 0,
        qc_status: derivedQC, destination_type: 'Stores', current_location: 'RM Stores',
        current_status: po.status ?? '',
        date: po.po_date ?? po.created_at?.split('T')[0] ?? '',
        created_at: po.created_at, updated_at: po.updated_at,
      })
    }
  }

  // ── 3. Job Orders (live) ──────────────────────────────────
  if (wantsJO) {
    let q = service
      .from('job_orders')
      .select('id,jo_number,source_type,component_code,component_name,uom,job_order_qty,completed_qty,status,jo_date,created_at,updated_at')
      .not('jo_number', 'is', null)

    if (reference_no) q = q.ilike('jo_number', `%${reference_no}%`)
    if (component)    q = q.or(`component_code.ilike.%${component}%,component_name.ilike.%${component}%`)
    if (date_from)    q = q.gte('jo_date', date_from)
    if (date_to)      q = q.lte('jo_date', date_to)

    const { data: jos } = await q
    for (const jo of jos ?? []) {
      const st = jo.source_type === 'Customer Shortage' ? 'JO (In-House)' : 'JO (Vendor)'
      if (source_type && source_type !== 'All' && st !== source_type) continue

      const completed = Number(jo.completed_qty ?? 0)
      const derivedQC =
        jo.status === 'Completed' ? 'Accepted' :
        jo.status === 'Cancelled' ? 'Rejected' : 'Pending'

      if (qc_status && qc_status !== 'All' && derivedQC !== qc_status) continue

      allRows.push({
        id: jo.id, source_type: st, reference_type: 'Job Order',
        reference_id: jo.id, reference_no: jo.jo_number,
        customer_order_no: null,
        component_code: jo.component_code ?? '', component_name: jo.component_name ?? '',
        description: jo.component_name ?? '', drawing_no: null,
        uom: jo.uom ?? 'Nos',
        required_qty: Number(jo.job_order_qty ?? 0),
        produced_received_qty: completed, accepted_qty: completed, rejected_qty: 0,
        qc_status: derivedQC,
        destination_type: jo.source_type === 'Customer Shortage' ? 'Assembly' : 'Stores',
        current_location: jo.source_type === 'Customer Shortage' ? 'Assembly' : 'RM Stores',
        current_status: jo.status ?? '',
        date: jo.jo_date ?? jo.created_at?.split('T')[0] ?? '',
        created_at: jo.created_at, updated_at: jo.updated_at,
      })
    }
  }

  // ── Sort by date desc, paginate ───────────────────────────
  allRows.sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : 0))
  const total    = allRows.length
  const paginated = allRows.slice((page - 1) * pageSize, page * pageSize)

  // ── KPIs ──────────────────────────────────────────────────
  const kpis = {
    total_items:       total,
    produced_from_wo:  allRows.filter(r => r.source_type.startsWith('WO')).length,
    received_from_po:  allRows.filter(r => r.source_type === 'PO' || r.source_type.startsWith('JO')).length,
    moved_to_stores:   allRows.filter(r => r.destination_type === 'Stores').length,
    moved_to_assembly: allRows.filter(r => r.destination_type === 'Assembly').length,
    qc_pending:        allRows.filter(r => r.qc_status === 'Pending').length,
    qc_rejected:       allRows.filter(r => r.qc_status === 'Rejected').length,
  }

  return NextResponse.json({ linkages: paginated, total, page, pageSize, kpis })
}

// POST /api/linkages — create a fulfillment linkage
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const service = getServiceClient()

  const { data, error } = await service
    .from('fulfillment_linkages')
    .insert({ ...body, created_by: user.id, updated_by: user.id })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ linkage: data })
}

// PATCH /api/linkages — update a fulfillment linkage
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  if (!body.id) return NextResponse.json({ error: 'id required' }, { status: 400 })

  const service = getServiceClient()
  const { id, ...fields } = body
  const { data, error } = await service
    .from('fulfillment_linkages')
    .update({ ...fields, updated_by: user.id })
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ linkage: data })
}
