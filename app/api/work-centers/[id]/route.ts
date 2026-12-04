import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

function getServiceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

// GET /api/work-centers/[id] — fetch a single work center by id
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const service = getServiceClient()
  const { data, error } = await service
    .from('work_centers')
    .select('*')
    .eq('id', id)
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: error.code === 'PGRST116' ? 404 : 500 })
  return NextResponse.json({ workCenter: data })
}

// PUT /api/work-centers/[id] — full update of a work center
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await request.json()
  const service = getServiceClient()

  const { data, error } = await service
    .from('work_centers')
    .update({
      wc_name:       body.wc_name?.trim() || null,
      short_name:    body.short_name?.trim() || null,
      description:   body.description?.trim() || null,
      department:    body.department || null,
      category:      body.category || null,
      location:      body.location || null,
      status:        body.status || 'Active',

      dept_head:        body.dept_head || null,
      supervisor:       body.supervisor || null,
      shift_incharge:   body.shift_incharge || null,
      primary_operator: body.primary_operator || null,
      backup_operator:  body.backup_operator || null,

      capacity_per_shift:    parseFloat(body.capacity_per_shift) || 8,
      num_shifts:            parseInt(body.num_shifts) || 1,
      working_days_per_week: parseInt(body.working_days_per_week) || 6,
      monthly_capacity:      body.monthly_capacity ? parseFloat(body.monthly_capacity) : null,
      efficiency_target:     body.efficiency_target ? parseFloat(body.efficiency_target) : null,
      oee_target:            body.oee_target ? parseFloat(body.oee_target) : null,

      machine_code:      body.machine_code?.trim() || null,
      machine_name:      body.machine_name?.trim() || null,
      machine_type:      body.machine_type || null,
      make:              body.make?.trim() || null,
      model:             body.model?.trim() || null,
      serial_number:     body.serial_number?.trim() || null,
      installation_date: body.installation_date || null,
      machine_capacity:  body.machine_capacity?.trim() || null,
      machine_status:    body.machine_status || null,

      allowed_operations:  body.allowed_operations || null,
      supported_families:  body.supported_families || null,
      supported_materials: body.supported_materials || null,
      can_handle_critical: body.can_handle_critical ?? false,
      can_handle_rework:   body.can_handle_rework ?? false,

      machine_hour_rate:      body.machine_hour_rate ? parseFloat(body.machine_hour_rate) : null,
      labour_hour_rate:       body.labour_hour_rate ? parseFloat(body.labour_hour_rate) : null,
      setup_cost:             body.setup_cost ? parseFloat(body.setup_cost) : null,
      power_cost_per_hour:    body.power_cost_per_hour ? parseFloat(body.power_cost_per_hour) : null,
      overhead_cost_per_hour: body.overhead_cost_per_hour ? parseFloat(body.overhead_cost_per_hour) : null,
      outsource_benchmark:    body.outsource_benchmark ? parseFloat(body.outsource_benchmark) : null,

      can_schedule:        body.can_schedule ?? true,
      allow_parallel:      body.allow_parallel ?? true,
      max_concurrent_jobs: parseInt(body.max_concurrent_jobs) || 1,
      allow_overtime:      body.allow_overtime ?? false,
      allow_outsourcing:   body.allow_outsourcing ?? false,
      is_bottleneck:       body.is_bottleneck ?? false,

      qc_checkpoint:        body.qc_checkpoint ?? true,
      inspection_equipment: body.inspection_equipment ?? true,
      calibration_required: body.calibration_required ?? true,
      special_inspection:   body.special_inspection || null,
      control_plan:         body.control_plan || null,

      preventive_maint: body.preventive_maint || null,
      maint_frequency:  body.maint_frequency || null,
      last_maint_date:  body.last_maint_date || null,
      next_maint_date:  body.next_maint_date || null,
      amc_available:    body.amc_available || null,
      maint_vendor:     body.maint_vendor || null,

      ppe_required:       body.ppe_required || null,
      safety_sop:         body.safety_sop || null,
      special_process:    body.special_process || null,
      certified_operator: body.certified_operator || null,
      risk_category:      body.risk_category || null,

      default_routing_ops:    body.default_routing_ops || null,
      default_dept:           body.default_dept || null,
      default_checklist:      body.default_checklist || null,
      auto_assign_supervisor: body.auto_assign_supervisor ?? true,
      auto_maint_alerts:      body.auto_maint_alerts ?? true,
      auto_calib_alerts:      body.auto_calib_alerts ?? true,

      updated_by: user.id,
    })
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ workCenter: data, wc_code: data.wc_code })
}
