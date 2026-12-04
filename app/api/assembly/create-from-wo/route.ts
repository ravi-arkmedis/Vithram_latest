import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// POST /api/assembly/create-from-wo
// Body: { work_order_id: string }
// 1. Fetches the work order + its routing operations
// 2. Creates an assembly_order linked to the WO
// 3. Seeds assembly_operations from the WO routing ops
// 4. Seeds assembly_material_issues from the WO sub_components JSONB
// 5. Updates work_order status to "In Process"
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { work_order_id } = body
  if (!work_order_id) return NextResponse.json({ error: 'work_order_id is required' }, { status: 400 })

  const service = getServiceClient()

  // ── 1. Fetch the work order ─────────────────────────────────────────────────
  const { data: wo, error: woErr } = await service
    .from('work_orders')
    .select('*')
    .eq('id', work_order_id)
    .single()

  if (woErr || !wo) return NextResponse.json({ error: 'Work order not found' }, { status: 404 })

  // Guard: do not create duplicates
  const { data: existing } = await service
    .from('assembly_orders')
    .select('id, asm_number')
    .eq('work_order_id', work_order_id)
    .maybeSingle()

  if (existing) {
    return NextResponse.json(
      { error: `Assembly order ${existing.asm_number} already exists for this work order.` },
      { status: 409 }
    )
  }

  // ── 2. Create the assembly order ────────────────────────────────────────────
  const { data: ao, error: aoErr } = await service
    .from('assembly_orders')
    .insert({
      work_order_id:      wo.id,
      wo_number:          wo.wo_number,
      order_id:           wo.order_id     ?? null,
      order_number:       wo.customer_order_no ?? null,
      customer_name:      wo.customer_name ?? null,
      customer_order_no:  wo.customer_order_no ?? null,
      component_code:     wo.component_code ?? null,
      component_name:     wo.component_name ?? null,
      drawing_no:         wo.drawing_no    ?? null,
      uom:                wo.uom           ?? null,
      assembly_qty:       wo.work_order_qty ?? 0,
      completed_qty:      0,
      rejected_qty:       0,
      planned_start_date: wo.planned_start_date    ?? null,
      planned_end_date:   wo.target_completion_date ?? null,
      status:             'Pending',
      // 035-enhanced columns
      priority:           wo.priority     ?? 'Medium',
      pump_model:         wo.component_name ?? null,
      team_assigned:      null,
      team_leader:        null,
      delivery_date:      wo.target_completion_date ?? null,
      component_readiness: 0,
      co_value_lakhs:     0,
      progress_pct:       0,
      is_delayed:         false,
      sub_components:     wo.sub_components ?? '[]',
      created_by:         user.id,
      updated_by:         user.id,
    })
    .select()
    .single()

  if (aoErr || !ao) {
    return NextResponse.json({ error: aoErr?.message ?? 'Failed to create assembly order' }, { status: 500 })
  }

  // ── 3. Seed assembly_operations from WO routing operations ─────────────────
  const { data: routingOps } = await service
    .from('work_order_routing_operations')
    .select('*')
    .eq('work_order_id', work_order_id)
    .order('seq_no', { ascending: true })

  if (routingOps && routingOps.length > 0) {
    const opsToInsert = routingOps.map((op: any) => ({
      assembly_order_id: ao.id,
      asm_number:        ao.asm_number,
      seq_no:            op.seq_no,
      operation_code:    op.operation_code ?? null,
      operation_name:    op.operation_name,
      work_centre:       op.work_center_code ?? op.work_centre ?? null,
      operator_name:     null,
      status:            'Pending',
      planned_qty:       wo.work_order_qty ?? 0,
      completed_qty:     0,
      rejected_qty:      0,
      rework_qty:        0,
      progress_pct:      0,
      operation_notes:   op.operation_desc ?? null,
    }))

    await service.from('assembly_operations').insert(opsToInsert)
  } else {
    // No routing ops — seed default pump assembly operations
    const defaultOps = [
      { seq: 1, name: 'Base Assembly',               wc: 'WC-01' },
      { seq: 2, name: 'Rotor Assembly',              wc: 'WC-02' },
      { seq: 3, name: 'Seal Installation',           wc: 'WC-03' },
      { seq: 4, name: 'Motor Mounting',              wc: 'WC-04' },
      { seq: 5, name: 'Alignment',                   wc: 'WC-04' },
      { seq: 6, name: 'Final Tightening',            wc: 'WC-05' },
      { seq: 7, name: 'Visual Inspection (Pre-Test)', wc: 'QC-01' },
    ]
    await service.from('assembly_operations').insert(
      defaultOps.map(o => ({
        assembly_order_id: ao.id,
        asm_number:        ao.asm_number,
        seq_no:            o.seq,
        operation_name:    o.name,
        work_centre:       o.wc,
        operator_name:     null,
        status:            'Pending',
        planned_qty:       wo.work_order_qty ?? 0,
        completed_qty:     0,
        rejected_qty:      0,
        rework_qty:        0,
        progress_pct:      0,
      }))
    )
  }

  // ── 4. Seed assembly_material_issues from WO sub_components JSONB ───────────
  const subComponents = Array.isArray(wo.sub_components) ? wo.sub_components : []
  if (subComponents.length > 0) {
    const matToInsert = subComponents.map((c: any) => ({
      assembly_order_id: ao.id,
      asm_number:        ao.asm_number,
      component_code:    c.component_code ?? c.code ?? '',
      component_name:    c.component_name ?? c.name ?? '',
      specification:     c.specification  ?? null,
      required_qty:      Number(c.qty_required ?? c.required_qty ?? 0),
      reserved_qty:      0,
      available_qty:     Number(c.qty_available ?? c.available_qty ?? 0),
      issued_qty:        0,
      issue_qty:         0,
      uom:               c.uom ?? wo.uom ?? 'Nos',
      store_location:    c.storage_location ?? null,
      batch_no:          null,
      line_status:       'Pending',
      transaction_type:  'Reserve',
      created_by:        user.id,
    }))
    await service.from('assembly_material_issues').insert(matToInsert)
  }

  // ── 5. Mark the work order as "In Process" ──────────────────────────────────
  await service
    .from('work_orders')
    .update({ status: 'In Process', updated_by: user.id })
    .eq('id', work_order_id)

  return NextResponse.json({ assembly: ao }, { status: 201 })
}
