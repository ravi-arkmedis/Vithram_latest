-- =============================================================
-- 019_work_order_routing_operations.sql
-- Run in Supabase SQL Editor AFTER 016_work_orders.sql
-- Creates a work_order_routing_operations table for per-WO
-- routing definitions (independent from the routing master).
-- =============================================================

CREATE TABLE IF NOT EXISTS public.work_order_routing_operations (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id        uuid NOT NULL REFERENCES public.work_orders(id) ON DELETE CASCADE,

  -- Sequence & identity
  seq_no               integer NOT NULL DEFAULT 10,
  operation_code       text NOT NULL,
  operation_name       text NOT NULL,

  -- Work centre
  work_center_code     text,
  work_center_id       uuid REFERENCES public.work_centers(id) ON DELETE SET NULL,

  -- Operation description
  operation_desc       text,

  -- Time fields (minutes)
  std_time_min         numeric(10,2) NOT NULL DEFAULT 0,
  setup_time_min       numeric(10,2) NOT NULL DEFAULT 0,
  move_time_min        numeric(10,2) NOT NULL DEFAULT 0,
  queue_time_min       numeric(10,2) NOT NULL DEFAULT 0,

  -- Flags
  qc_required          boolean NOT NULL DEFAULT false,
  outsource_allowed    boolean NOT NULL DEFAULT false,
  inspection_required  boolean NOT NULL DEFAULT false,

  -- Outsource details (shown when outsource_allowed = true)
  preferred_vendor     text,
  vendor_lead_time_days integer,
  expected_return_days  integer,
  default_jo_vendor    text,
  outsource_op_desc    text,
  outsource_remarks    text,

  -- QC / Inspection
  qc_checkpoint        text,    -- e.g. "CNC Turning Checksheet"

  -- Remarks
  remarks              text,

  -- Audit
  created_by           uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by           uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.set_wo_routing_ops_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_wo_routing_ops_updated_at ON public.work_order_routing_operations;
CREATE TRIGGER trg_wo_routing_ops_updated_at
  BEFORE UPDATE ON public.work_order_routing_operations
  FOR EACH ROW EXECUTE FUNCTION public.set_wo_routing_ops_updated_at();

-- RLS
ALTER TABLE public.work_order_routing_operations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "wo_routing_ops_select" ON public.work_order_routing_operations;
CREATE POLICY "wo_routing_ops_select" ON public.work_order_routing_operations
  FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "wo_routing_ops_insert" ON public.work_order_routing_operations;
CREATE POLICY "wo_routing_ops_insert" ON public.work_order_routing_operations
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "wo_routing_ops_update" ON public.work_order_routing_operations;
CREATE POLICY "wo_routing_ops_update" ON public.work_order_routing_operations
  FOR UPDATE USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "wo_routing_ops_delete" ON public.work_order_routing_operations;
CREATE POLICY "wo_routing_ops_delete" ON public.work_order_routing_operations
  FOR DELETE USING (auth.role() = 'authenticated');

-- Indexes
CREATE INDEX IF NOT EXISTS idx_wo_routing_ops_wo_id ON public.work_order_routing_operations(work_order_id);
CREATE INDEX IF NOT EXISTS idx_wo_routing_ops_seq   ON public.work_order_routing_operations(work_order_id, seq_no);
