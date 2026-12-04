-- =============================================================
-- 029_jo_routing_handoff.sql
-- Run AFTER 026_jo_material_issue.sql and 020_work_order_operation_executions.sql
-- Enables JO → QC → Continue Routing handoff:
--   1. Adds qc_status + next_operation_unlocked to jo_vendor_returns
--   2. Adds unlocked_at + unlock_source to work_order_operation_executions
--      so we know WHY an operation became available (manual / JO-QC-pass / etc.)
-- =============================================================

-- ── 1. jo_vendor_returns additions ───────────────────────────
ALTER TABLE public.jo_vendor_returns
  ADD COLUMN IF NOT EXISTS qc_status           text DEFAULT 'Pending';
  -- values: Pending | Accepted | Rejected

ALTER TABLE public.jo_vendor_returns
  ADD COLUMN IF NOT EXISTS qc_inspected_by     text DEFAULT NULL;

ALTER TABLE public.jo_vendor_returns
  ADD COLUMN IF NOT EXISTS qc_inspected_at     timestamptz DEFAULT NULL;

ALTER TABLE public.jo_vendor_returns
  ADD COLUMN IF NOT EXISTS qc_reject_reason    text DEFAULT NULL;

ALTER TABLE public.jo_vendor_returns
  ADD COLUMN IF NOT EXISTS next_operation_unlocked  boolean NOT NULL DEFAULT false;

ALTER TABLE public.jo_vendor_returns
  ADD COLUMN IF NOT EXISTS next_operation_execution_id  uuid DEFAULT NULL;
  -- stores the work_order_operation_executions.id that was unlocked

-- ── 2. work_order_operation_executions additions ─────────────
ALTER TABLE public.work_order_operation_executions
  ADD COLUMN IF NOT EXISTS unlocked_at         timestamptz DEFAULT NULL;

ALTER TABLE public.work_order_operation_executions
  ADD COLUMN IF NOT EXISTS unlock_source       text DEFAULT NULL;
  -- values: NULL (manual/default) | 'JO_QC_PASS' | 'PREV_OP_COMPLETE'

ALTER TABLE public.work_order_operation_executions
  ADD COLUMN IF NOT EXISTS unlock_reference_id uuid DEFAULT NULL;
  -- stores the jo_vendor_returns.id that triggered the unlock

-- Indexes
CREATE INDEX IF NOT EXISTS idx_jo_returns_qc_status
  ON public.jo_vendor_returns(qc_status);

CREATE INDEX IF NOT EXISTS idx_wo_op_exec_unlocked
  ON public.work_order_operation_executions(unlocked_at);
