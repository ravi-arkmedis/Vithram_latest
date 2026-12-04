-- =============================================================
-- 040_assembly_master_fix.sql
-- Master cleanup migration covering all remaining schema gaps
-- discovered in deep audit of the assembly module.
-- Run after 039_assembly_operations_master.sql
-- =============================================================

-- ── 1. assembly_operations: normalise work_centre column ─────────────────────
-- The base table (033) created work_center (no 'e').
-- Code was updated to use work_centre, so ensure both exist and are synced.
ALTER TABLE public.assembly_operations
  ADD COLUMN IF NOT EXISTS work_centre text;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name   = 'assembly_operations'
       AND column_name  = 'work_center'
  ) THEN
    -- Copy any existing data from old column to new column
    UPDATE public.assembly_operations
       SET work_centre = work_center
     WHERE work_centre IS NULL AND work_center IS NOT NULL;
  END IF;
END;
$$;

-- ── 2. assembly_operations: add rejected_qty, rework_qty if missing ────────────
ALTER TABLE public.assembly_operations
  ADD COLUMN IF NOT EXISTS rejected_qty     numeric(12,3) DEFAULT 0;
ALTER TABLE public.assembly_operations
  ADD COLUMN IF NOT EXISTS rework_qty       numeric(12,3) DEFAULT 0;
ALTER TABLE public.assembly_operations
  ADD COLUMN IF NOT EXISTS operation_notes  text;
ALTER TABLE public.assembly_operations
  ADD COLUMN IF NOT EXISTS progress_pct     numeric(5,2)  DEFAULT 0;

-- ── 3. assembly_material_issues: ensure all columns exist ─────────────────────
ALTER TABLE public.assembly_material_issues
  ADD COLUMN IF NOT EXISTS specification       text;
ALTER TABLE public.assembly_material_issues
  ADD COLUMN IF NOT EXISTS available_qty       numeric(12,3) DEFAULT 0;
ALTER TABLE public.assembly_material_issues
  ADD COLUMN IF NOT EXISTS issue_qty           numeric(12,3) DEFAULT 0;
ALTER TABLE public.assembly_material_issues
  ADD COLUMN IF NOT EXISTS batch_no            text;
ALTER TABLE public.assembly_material_issues
  ADD COLUMN IF NOT EXISTS line_status         text DEFAULT 'Pending';
ALTER TABLE public.assembly_material_issues
  ADD COLUMN IF NOT EXISTS work_centre         text;
ALTER TABLE public.assembly_material_issues
  ADD COLUMN IF NOT EXISTS rack_bin            text;
ALTER TABLE public.assembly_material_issues
  ADD COLUMN IF NOT EXISTS issued_to_operator  text;
ALTER TABLE public.assembly_material_issues
  ADD COLUMN IF NOT EXISTS reference_note      text;
ALTER TABLE public.assembly_material_issues
  ADD COLUMN IF NOT EXISTS team_leader         text;
ALTER TABLE public.assembly_material_issues
  ADD COLUMN IF NOT EXISTS store_name          text;
ALTER TABLE public.assembly_material_issues
  ADD COLUMN IF NOT EXISTS asm_number          text;
ALTER TABLE public.assembly_material_issues
  ADD COLUMN IF NOT EXISTS component_code      text;
-- component_code is NOT NULL in base schema but may fail if already exists — skip with IF NOT EXISTS

-- ── 4. assembly_orders: add all enhanced columns ──────────────────────────────
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS priority              text DEFAULT 'Medium';
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS team_assigned         text;
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS delivery_date         date;
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS component_readiness   numeric(5,2) DEFAULT 0;
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS pump_model            text;
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS co_value_lakhs        numeric(12,4) DEFAULT 0;
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS progress_pct          numeric(5,2) DEFAULT 0;
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS is_delayed            boolean DEFAULT false;
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS last_activity         text;
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS last_activity_at      timestamptz;
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS completed_by          text;
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS completed_at          timestamptz;
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS total_duration_minutes integer;
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS good_qty              numeric(12,3) DEFAULT 0;
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS rework_qty            numeric(12,3) DEFAULT 0;
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS completion_remarks    text;
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS work_centre           text;
ALTER TABLE public.assembly_orders
  ADD COLUMN IF NOT EXISTS team_leader           text;

-- ── 5. Fix status values already in DB to match spec status flow ──────────────
-- Spec status flow:
--   Components Pending → Ready To Assemble → Material Issued →
--   Assembly In Progress → Assembly Completed → Sent To Testing
-- Normalise any old status values
UPDATE public.assembly_orders
   SET status = 'Assembly Completed'
 WHERE status IN ('Assembly Complete', 'Completed') AND completed_at IS NOT NULL;

UPDATE public.assembly_orders
   SET status = 'Sent To Testing'
 WHERE status IN ('Testing Pending', 'QC Pending');

-- ── 6. Ensure assembly_operations_master table exists (from 039) ──────────────
CREATE TABLE IF NOT EXISTS public.assembly_operations_master (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operation_code          text UNIQUE NOT NULL,
  operation_name          text NOT NULL,
  default_work_centre     text,
  typical_duration_minutes integer,
  category                text,
  is_active               boolean DEFAULT true,
  description             text,
  created_at              timestamptz DEFAULT now(),
  updated_at              timestamptz DEFAULT now()
);

INSERT INTO public.assembly_operations_master
  (operation_code, operation_name, default_work_centre, typical_duration_minutes, category)
VALUES
  ('OP-010', 'Base Assembly',                'WC-01', 60,  'Mechanical'),
  ('OP-020', 'Rotor Assembly',               'WC-02', 90,  'Mechanical'),
  ('OP-030', 'Seal Installation',            'WC-03', 45,  'Mechanical'),
  ('OP-040', 'Motor Mounting',               'WC-04', 60,  'Electrical'),
  ('OP-050', 'Alignment',                    'WC-04', 30,  'Mechanical'),
  ('OP-060', 'Final Tightening',             'WC-05', 30,  'Mechanical'),
  ('OP-070', 'Visual Inspection (Pre-Test)', 'QC-01', 20,  'QC'),
  ('OP-080', 'Hydraulic Testing',            'QC-02', 60,  'QC'),
  ('OP-090', 'Painting & Finishing',         'WC-06', 120, 'Finishing'),
  ('OP-100', 'Packaging',                    'WC-07', 30,  'Dispatch')
ON CONFLICT (operation_code) DO NOTHING;

ALTER TABLE public.assembly_operations_master ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "asm_ops_master_select" ON public.assembly_operations_master;
CREATE POLICY "asm_ops_master_select" ON public.assembly_operations_master
  FOR SELECT USING (auth.role() = 'authenticated');
DROP POLICY IF EXISTS "asm_ops_master_insert" ON public.assembly_operations_master;
CREATE POLICY "asm_ops_master_insert" ON public.assembly_operations_master
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');
DROP POLICY IF EXISTS "asm_ops_master_update" ON public.assembly_operations_master;
CREATE POLICY "asm_ops_master_update" ON public.assembly_operations_master
  FOR UPDATE USING (auth.role() = 'authenticated');

-- ── 7. Re-sequence any broken assembly_operations rows (seq_no all = 1) ───────
WITH ranked AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY assembly_order_id
      ORDER BY created_at ASC, id ASC
    ) AS new_seq
  FROM public.assembly_operations
  WHERE assembly_order_id IN (
    SELECT assembly_order_id
    FROM public.assembly_operations
    GROUP BY assembly_order_id
    HAVING COUNT(DISTINCT seq_no) = 1
  )
)
UPDATE public.assembly_operations ao
   SET seq_no = r.new_seq
  FROM ranked r
 WHERE ao.id = r.id;
