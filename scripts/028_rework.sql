-- =============================================================
-- 028_rework.sql
-- Run AFTER 021_wip_production.sql
-- Adds rework tracking:
--   1. rework_status column on wip_production_sessions
--   2. rework_work_orders table — each rejected QC session that has
--      rework_qty > 0 gets a row here linking back to the original
--      work order and session.
-- =============================================================

-- ── 1. Add rework_status to wip_production_sessions ─────────
ALTER TABLE public.wip_production_sessions
  ADD COLUMN IF NOT EXISTS rework_status text DEFAULT NULL;
-- values: NULL (not applicable) | 'Pending' | 'In Progress' | 'Completed'

-- ── 2. rework_work_orders table ──────────────────────────────
CREATE TABLE IF NOT EXISTS public.rework_work_orders (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Source linkage (plain uuid — no FK to avoid cascade issues)
  original_work_order_id  uuid NOT NULL,
  original_wo_number      text,
  original_session_id     uuid NOT NULL,

  -- Component details (denormalised for fast reads)
  component_code          text,
  component_name          text,
  drawing_no              text,
  uom                     text,
  operation_no            integer,
  operation_name          text,
  work_center_code        text,

  -- Rework specifics
  rework_qty              numeric(12,3) NOT NULL DEFAULT 0,
  rework_reason           text,       -- copied from reject_reason
  rework_instructions     text,       -- optional additional notes
  rework_status           text NOT NULL DEFAULT 'Pending',
  -- Pending | In Progress | Completed | Scrapped

  -- Completion tracking
  good_qty_after_rework   numeric(12,3) NOT NULL DEFAULT 0,
  scrapped_qty            numeric(12,3) NOT NULL DEFAULT 0,
  completed_at            timestamptz,

  -- Audit
  created_by              uuid,
  updated_by              uuid,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now()
);

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.set_rework_wo_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END;
$$;

DROP TRIGGER IF EXISTS trg_rework_wo_updated_at ON public.rework_work_orders;
CREATE TRIGGER trg_rework_wo_updated_at
  BEFORE UPDATE ON public.rework_work_orders
  FOR EACH ROW EXECUTE FUNCTION public.set_rework_wo_updated_at();

-- RLS
ALTER TABLE public.rework_work_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "rework_wo_select" ON public.rework_work_orders;
CREATE POLICY "rework_wo_select" ON public.rework_work_orders
  FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "rework_wo_insert" ON public.rework_work_orders;
CREATE POLICY "rework_wo_insert" ON public.rework_work_orders
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "rework_wo_update" ON public.rework_work_orders;
CREATE POLICY "rework_wo_update" ON public.rework_work_orders
  FOR UPDATE USING (auth.role() = 'authenticated');

-- Indexes
CREATE INDEX IF NOT EXISTS idx_rework_wo_original_wo
  ON public.rework_work_orders(original_work_order_id);
CREATE INDEX IF NOT EXISTS idx_rework_wo_session
  ON public.rework_work_orders(original_session_id);
CREATE INDEX IF NOT EXISTS idx_rework_wo_status
  ON public.rework_work_orders(rework_status);
