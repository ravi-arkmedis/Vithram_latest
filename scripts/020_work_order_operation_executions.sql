-- =============================================================
-- 020_work_order_operation_executions.sql
-- Run in Supabase SQL Editor AFTER 019_work_order_routing_operations.sql
-- Tracks execution-time data for each WO routing operation:
-- planned/actual start & finish, progress, operator, machine, status.
-- =============================================================

CREATE TABLE IF NOT EXISTS public.work_order_operation_executions (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id           uuid NOT NULL REFERENCES public.work_orders(id) ON DELETE CASCADE,
  routing_operation_id    uuid REFERENCES public.work_order_routing_operations(id) ON DELETE SET NULL,

  -- Denormalised for convenience (so we can query without joins)
  seq_no                  integer NOT NULL DEFAULT 10,
  operation_code          text NOT NULL,
  operation_name          text NOT NULL,
  work_center_code        text,

  -- Scheduling
  planned_start           timestamptz,
  planned_finish          timestamptz,
  actual_start            timestamptz,
  actual_finish           timestamptz,

  -- Execution
  status                  text NOT NULL DEFAULT 'Pending',  -- Pending / Waiting / In Progress / Completed / On Hold
  progress_pct            integer NOT NULL DEFAULT 0 CHECK (progress_pct BETWEEN 0 AND 100),
  operator_name           text,
  machine_name            text,

  -- Audit
  created_by              uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by              uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now()
);

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.set_wo_op_exec_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_wo_op_exec_updated_at ON public.work_order_operation_executions;
CREATE TRIGGER trg_wo_op_exec_updated_at
  BEFORE UPDATE ON public.work_order_operation_executions
  FOR EACH ROW EXECUTE FUNCTION public.set_wo_op_exec_updated_at();

-- RLS
ALTER TABLE public.work_order_operation_executions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "wo_op_exec_select" ON public.work_order_operation_executions;
CREATE POLICY "wo_op_exec_select" ON public.work_order_operation_executions
  FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "wo_op_exec_insert" ON public.work_order_operation_executions;
CREATE POLICY "wo_op_exec_insert" ON public.work_order_operation_executions
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "wo_op_exec_update" ON public.work_order_operation_executions;
CREATE POLICY "wo_op_exec_update" ON public.work_order_operation_executions
  FOR UPDATE USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "wo_op_exec_delete" ON public.work_order_operation_executions;
CREATE POLICY "wo_op_exec_delete" ON public.work_order_operation_executions
  FOR DELETE USING (auth.role() = 'authenticated');

-- Indexes
CREATE INDEX IF NOT EXISTS idx_wo_op_exec_wo_id ON public.work_order_operation_executions(work_order_id);
CREATE INDEX IF NOT EXISTS idx_wo_op_exec_seq   ON public.work_order_operation_executions(work_order_id, seq_no);
CREATE INDEX IF NOT EXISTS idx_wo_op_exec_status ON public.work_order_operation_executions(status);
