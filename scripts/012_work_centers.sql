-- ============================================================
-- Vithram Operating System - Work Centers Schema
-- Run this manually in your Supabase SQL editor AFTER 011_operations_master.sql
-- ============================================================

-- 1. WORK CENTERS TABLE
CREATE TABLE IF NOT EXISTS public.work_centers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Auto-generated code (e.g. WC-0001)
  wc_code TEXT NOT NULL UNIQUE,

  -- 1. Basic Information
  wc_name        TEXT NOT NULL,
  short_name     TEXT,
  description    TEXT,
  department     TEXT,
  category       TEXT,
  location       TEXT,
  status         TEXT NOT NULL DEFAULT 'Active',

  -- 2. Ownership (stored as user IDs)
  dept_head        UUID REFERENCES auth.users(id),
  supervisor       UUID REFERENCES auth.users(id),
  shift_incharge   UUID REFERENCES auth.users(id),
  primary_operator UUID REFERENCES auth.users(id),
  backup_operator  UUID REFERENCES auth.users(id),

  -- 3. Capacity Planning
  capacity_per_shift   NUMERIC DEFAULT 8,
  num_shifts           INT DEFAULT 1,
  working_days_per_week INT DEFAULT 6,
  capacity_per_day     NUMERIC GENERATED ALWAYS AS (capacity_per_shift * num_shifts) STORED,
  monthly_capacity     NUMERIC,
  efficiency_target    NUMERIC,
  oee_target           NUMERIC,

  -- 4. Machine Details
  machine_code      TEXT,
  machine_name      TEXT,
  machine_type      TEXT,
  make              TEXT,
  model             TEXT,
  serial_number     TEXT,
  installation_date DATE,
  machine_capacity  TEXT,
  machine_status    TEXT,

  -- 5. Operation Mapping
  allowed_operations    TEXT,
  supported_families    TEXT,
  supported_materials   TEXT,
  can_handle_critical   BOOLEAN DEFAULT FALSE,
  can_handle_rework     BOOLEAN DEFAULT FALSE,

  -- 6. Costing
  machine_hour_rate     NUMERIC,
  labour_hour_rate      NUMERIC,
  setup_cost            NUMERIC,
  power_cost_per_hour   NUMERIC,
  overhead_cost_per_hour NUMERIC,
  outsource_benchmark   NUMERIC,

  -- 7. Scheduling Rules
  can_schedule         BOOLEAN DEFAULT TRUE,
  allow_parallel       BOOLEAN DEFAULT TRUE,
  max_concurrent_jobs  INT DEFAULT 1,
  allow_overtime       BOOLEAN DEFAULT FALSE,
  allow_outsourcing    BOOLEAN DEFAULT FALSE,
  is_bottleneck        BOOLEAN DEFAULT FALSE,

  -- 8. Quality
  qc_checkpoint          BOOLEAN DEFAULT TRUE,
  inspection_equipment   BOOLEAN DEFAULT TRUE,
  calibration_required   BOOLEAN DEFAULT TRUE,
  special_inspection     TEXT,
  control_plan           TEXT,

  -- 9. Maintenance
  preventive_maint       TEXT,
  maint_frequency        TEXT,
  last_maint_date        DATE,
  next_maint_date        DATE,
  amc_available          TEXT,
  maint_vendor           TEXT,

  -- 10. Safety
  ppe_required           TEXT,
  safety_sop             TEXT,
  special_process        TEXT,
  certified_operator     TEXT,
  risk_category          TEXT,

  -- 12. Integration Settings
  default_routing_ops    TEXT,
  default_dept           TEXT,
  default_checklist      TEXT,
  auto_assign_supervisor  BOOLEAN DEFAULT TRUE,
  auto_maint_alerts       BOOLEAN DEFAULT TRUE,
  auto_calib_alerts       BOOLEAN DEFAULT TRUE,

  -- Record mode
  record_mode  TEXT NOT NULL DEFAULT 'active',   -- 'active' | 'draft'

  -- Audit
  created_by UUID REFERENCES auth.users(id),
  updated_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.work_centers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "wc_select_authenticated" ON public.work_centers
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "wc_insert_authenticated" ON public.work_centers
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "wc_update_authenticated" ON public.work_centers
  FOR UPDATE USING (auth.uid() IS NOT NULL);

CREATE POLICY "wc_delete_authenticated" ON public.work_centers
  FOR DELETE USING (auth.uid() IS NOT NULL);


-- 2. Auto-increment sequence for WC code
CREATE SEQUENCE IF NOT EXISTS public.wc_code_seq START 1;

-- 3. Function to generate a WC code (WC-0001, WC-0002, ...)
CREATE OR REPLACE FUNCTION public.generate_wc_code()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.wc_code IS NULL OR NEW.wc_code = '' THEN
    NEW.wc_code := 'WC-' || LPAD(nextval('public.wc_code_seq')::TEXT, 4, '0');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS wc_code_trigger ON public.work_centers;
CREATE TRIGGER wc_code_trigger
  BEFORE INSERT ON public.work_centers
  FOR EACH ROW EXECUTE FUNCTION public.generate_wc_code();


-- 4. updated_at trigger
DROP TRIGGER IF EXISTS wc_updated_at ON public.work_centers;
CREATE TRIGGER wc_updated_at
  BEFORE UPDATE ON public.work_centers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
