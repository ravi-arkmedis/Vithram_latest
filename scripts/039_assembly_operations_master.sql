-- =============================================================
-- 039_assembly_operations_master.sql
--
-- 1. Creates assembly_operations_master table — a library of
--    standard operations (e.g. Base Assembly, Rotor Assembly)
--    that can be reused across products / assembly orders.
--    Referenced by create-from-wo when no WO routing exists.
--
-- 2. Adds work_centre column to assembly_operations if it does
--    not exist (older installs may only have work_center from
--    an earlier migration).
--
-- 3. Fixes any assembly_operations rows that were inserted with
--    the wrong field name (operation_no instead of seq_no),
--    leaving seq_no = 1 (default) for every row in the same
--    order. Re-derives a clean sequence based on created_at
--    order within each assembly_order_id.
--
-- Run after 037_assembly_operations_enhance.sql
-- =============================================================

-- ── 1. Assembly Operations Master ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.assembly_operations_master (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Operation identity
  operation_code text UNIQUE NOT NULL,
  operation_name text NOT NULL,

  -- Default work centre for this operation
  default_work_centre text,

  -- Typical duration in minutes
  typical_duration_minutes integer,

  -- Category (e.g. Mechanical, Electrical, QC)
  category       text,

  -- Whether this operation is active / selectable
  is_active      boolean DEFAULT true,

  description    text,
  created_at     timestamptz DEFAULT now(),
  updated_at     timestamptz DEFAULT now()
);

-- Seed standard pump assembly operations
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

-- RLS
ALTER TABLE public.assembly_operations_master ENABLE ROW LEVEL SECURITY;
CREATE POLICY "asm_ops_master_select" ON public.assembly_operations_master
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "asm_ops_master_insert" ON public.assembly_operations_master
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "asm_ops_master_update" ON public.assembly_operations_master
  FOR UPDATE USING (auth.role() = 'authenticated');

-- ── 2. Ensure work_centre column exists on assembly_operations ────────────────
-- (033 uses work_centre; some earlier patches may have added work_center)
ALTER TABLE public.assembly_operations
  ADD COLUMN IF NOT EXISTS work_centre text;

-- If work_center (no 'e') exists, copy values over then we can ignore it
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name   = 'assembly_operations'
       AND column_name  = 'work_center'
  ) THEN
    UPDATE public.assembly_operations
       SET work_centre = work_center
     WHERE work_centre IS NULL AND work_center IS NOT NULL;
  END IF;
END;
$$;

-- ── 3. Fix seq_no for rows that were inserted with wrong field name ─────────
-- When create-from-wo used `operation_no` (non-existent column) instead of
-- `seq_no`, every row in the same assembly order got seq_no = 1 (the DEFAULT).
-- Re-assign sequential integers ordered by created_at within each order.
WITH ranked AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY assembly_order_id
      ORDER BY created_at ASC, id ASC
    ) AS new_seq
  FROM public.assembly_operations
  WHERE assembly_order_id IN (
    -- Only fix orders where ALL ops have the same seq_no (= broken orders)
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
