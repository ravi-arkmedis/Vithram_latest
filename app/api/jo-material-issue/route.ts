import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/jo-material-issue — list JOs that are Approved / In Progress (need material issue or have issued)
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const issue_status = searchParams.get('issue_status') // Not Issued | Issued | Partially Issued
  const search       = searchParams.get('search')

  const service = getServiceClient()

  let query = service
    .from('job_orders')
    .select('id,jo_number,jo_date,status,priority,work_order_id,wo_number,component_code,component_name,uom,job_order_qty,completed_qty,operation_name,vendor_code,vendor_name,material_issue_date,expected_return_date,material_issue_status,issued_qty,material_return_status,returned_qty,actual_return_date,return_dc_number,return_remarks,special_instructions,created_at')
    .in('status', ['Approved', 'In Progress', 'Material Issued', 'Completed'])
    .order('jo_date', { ascending: false })

  if (issue_status && issue_status !== 'All') query = query.eq('material_issue_status', issue_status)
  if (search) query = query.or(`jo_number.ilike.%${search}%,component_name.ilike.%${search}%,vendor_name.ilike.%${search}%`)

  const { data, error } = await query
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Fetch materials for each JO
  const joIds = (data ?? []).map((j: Record<string, unknown>) => j.id)
  let materialsMap: Record<string, unknown[]> = {}
  if (joIds.length > 0) {
    const { data: mats } = await service
      .from('job_order_materials')
      .select('*')
      .in('job_order_id', joIds)
    for (const m of mats ?? []) {
      const mid = (m as Record<string, string>).job_order_id
      if (!materialsMap[mid]) materialsMap[mid] = []
      materialsMap[mid].push(m)
    }
  }

  const enriched = (data ?? []).map((jo: Record<string, unknown>) => ({
    ...jo,
    materials: materialsMap[jo.id as string] ?? [],
  }))

  const kpis = {
    total:            enriched.length,
    not_issued:       enriched.filter(j => (j as any).material_issue_status === 'Not Issued').length,
    issued:           enriched.filter(j => (j as any).material_issue_status === 'Issued').length,
    partially_issued: enriched.filter(j => (j as any).material_issue_status === 'Partially Issued').length,
    returned:         enriched.filter(j => (j as any).material_return_status === 'Returned').length,
  }

  return NextResponse.json({ jobOrders: enriched, kpis })
}

// PATCH /api/jo-material-issue — record material issue to vendor
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { id, issued_qty, material_issue_date, material_issue_status, ...rest } = body
  if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 })

  const service = getServiceClient()

  const updatePayload: Record<string, unknown> = { ...rest }
  if (issued_qty           !== undefined) updatePayload.issued_qty           = Number(issued_qty)
  if (material_issue_date  !== undefined) updatePayload.material_issue_date  = material_issue_date
  if (material_issue_status !== undefined) updatePayload.material_issue_status = material_issue_status

  // Auto-derive issue status from qty if not explicitly set
  if (issued_qty !== undefined && !material_issue_status) {
    const { data: jo } = await service.from('job_orders').select('job_order_qty').eq('id', id).single()
    if (jo) {
      const total = Number(jo.job_order_qty) || 0
      const issued = Number(issued_qty) || 0
      updatePayload.material_issue_status =
        issued === 0     ? 'Not Issued' :
        issued >= total  ? 'Issued'     : 'Partially Issued'
      // Mark JO status as Material Issued
      if (issued > 0) updatePayload.status = 'Material Issued'
    }
  }

  const { data, error } = await service
    .from('job_orders')
    .update(updatePayload)
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ jobOrder: data })
}
