-- =============================================================
-- 021_wip_production.sql
-- Run in Supabase SQL Editor AFTER 020_work_order_operation_executions.sql
-- Creates tables for WIP / Production Execution tracking:
--   wip_production_sessions  – tracks operation start/pause/complete + qty
--   wip_material_consumptions – tracks material issued/consumed per session
-- =============================================================

-- ── WIP Production Sessions ────────────────────────────────────────────────────
-- One row per "operation session" on the shop floor.
-- A session links a work order + a specific routing operation execution.
CREATE TABLE IF NOT EXISTS public.wip_production_sessions (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Links
  work_order_id           uuid NOT NULL,
  execution_id            uuid,

  -- Denormalised for fast reads
  wo_number               text,
  operation_no            integer,
  operation_name          text,
  work_center_code        text,
  machine_name            text,
  operator_name           text,
  shift                   text,   -- e.g. "A (06:00 AM - 02:00 PM)"
  session_date            date NOT NULL DEFAULT CURRENT_DATE,

  -- Timer
  operation_started_at    timestamptz,
  operation_paused_at     timestamptz,
  operation_resumed_at    timestamptz,
  operation_completed_at  timestamptz,
  elapsed_seconds         integer NOT NULL DEFAULT 0,   -- cumulative elapsed (updated on pause/complete)

  -- Status
  session_status          text NOT NULL DEFAULT 'Not Started',  -- Not Started / In Progress / Paused / Completed

  -- Production Count
  good_qty                numeric(12,3) NOT NULL DEFAULT 0,
  rejected_qty            numeric(12,3) NOT NULL DEFAULT 0,
  balance_qty             numeric(12,3) NOT NULL DEFAULT 0,

  -- Quality
  qc_required             boolean NOT NULL DEFAULT false,
  inspection_status       text,     -- Pending / Pass / Fail
  rework_qty              numeric(12,3) NOT NULL DEFAULT 0,
  reject_reason           text,
  sent_to_qc              boolean NOT NULL DEFAULT false,

  -- Next target
  next_target_qty         numeric(12,3),
  next_target_time        text,    -- e.g. "8 Nos by 02:00 PM"

  -- Audit
  last_count_at           timestamptz,
  last_updated_by         text,
  created_by              uuid,
  updated_by              uuid,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now()
);

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.set_wip_session_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END;
$$;

DROP TRIGGER IF EXISTS trg_wip_session_updated_at ON public.wip_production_sessions;
CREATE TRIGGER trg_wip_session_updated_at
  BEFORE UPDATE ON public.wip_production_sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_wip_session_updated_at();

-- RLS
ALTER TABLE public.wip_production_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "wip_sessions_select" ON public.wip_production_sessions;
CREATE POLICY "wip_sessions_select" ON public.wip_production_sessions
  FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "wip_sessions_insert" ON public.wip_production_sessions;
CREATE POLICY "wip_sessions_insert" ON public.wip_production_sessions
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "wip_sessions_update" ON public.wip_production_sessions;
CREATE POLICY "wip_sessions_update" ON public.wip_production_sessions
  FOR UPDATE USING (auth.role() = 'authenticated');

-- Indexes
CREATE INDEX IF NOT EXISTS idx_wip_sessions_wo_id   ON public.wip_production_sessions(work_order_id);
CREATE INDEX IF NOT EXISTS idx_wip_sessions_date    ON public.wip_production_sessions(session_date);
CREATE INDEX IF NOT EXISTS idx_wip_sessions_status  ON public.wip_production_sessions(session_status);

-- ── WIP Material Consumptions ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.wip_material_consumptions (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id         uuid NOT NULL,
  work_order_id      uuid NOT NULL,

  -- Material identity
  material_code      text NOT NULL,
  material_name      text,
  uom                text,

  -- Quantities
  required_qty       numeric(12,3) NOT NULL DEFAULT 0,
  issued_qty         numeric(12,3) NOT NULL DEFAULT 0,
  consumed_qty       numeric(12,3) NOT NULL DEFAULT 0,
  balance_qty        numeric(12,3) GENERATED ALWAYS AS (issued_qty - consumed_qty) STORED,

  -- Audit
  created_by         uuid,
  updated_by         uuid,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.set_wip_material_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END;
$$;

DROP TRIGGER IF EXISTS trg_wip_material_updated_at ON public.wip_material_consumptions;
CREATE TRIGGER trg_wip_material_updated_at
  BEFORE UPDATE ON public.wip_material_consumptions
  FOR EACH ROW EXECUTE FUNCTION public.set_wip_material_updated_at();

-- RLS
ALTER TABLE public.wip_material_consumptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "wip_materials_select" ON public.wip_material_consumptions;
CREATE POLICY "wip_materials_select" ON public.wip_material_consumptions
  FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "wip_materials_insert" ON public.wip_material_consumptions;
CREATE POLICY "wip_materials_insert" ON public.wip_material_consumptions
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "wip_materials_update" ON public.wip_material_consumptions;
CREATE POLICY "wip_materials_update" ON public.wip_material_consumptions
  FOR UPDATE USING (auth.role() = 'authenticated');

-- Indexes
CREATE INDEX IF NOT EXISTS idx_wip_materials_session_id ON public.wip_material_consumptions(session_id);
CREATE INDEX IF NOT EXISTS idx_wip_materials_wo_id      ON public.wip_material_consumptions(work_order_id);
