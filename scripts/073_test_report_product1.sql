-- ============================================================
-- Vithram Operating System - TST/R/01 Test Report - Product 1 Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "TST-R-01 Test Report - Product 1" tab in Documents
-- (/dashboard/documents), matching the "TEST REPORT - PRODUCT 1" paper
-- form (Doc No: TST/R/01) — a key/value spec header, a 25-row
-- performance-readings table (S.No, Flow, Pressure, Current, R/Y/B
-- Phase, Power), a Seal Observation block with a Noise Level field, and
-- Checked By / Inspected By signatures.
--
-- Purely additive — does not touch any existing test/inspection forms
-- such as TST-R-02 Hydro Test Report or TST-R-03 Internal NC Register.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.test_report_product1 (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's own
  -- reference — the printed form itself has no title field.
  title             TEXT,
  doc_no            TEXT NOT NULL DEFAULT 'TST/R/01',
  rev_no            TEXT NOT NULL DEFAULT '00',
  rev_date          TEXT NOT NULL DEFAULT '01.12.2022',

  -- Key/value spec header fields (all free text, matching the paper form)
  test_report_no    TEXT,
  report_date       TEXT,
  sd_no             TEXT,
  front_clearance   TEXT,
  pump_model        TEXT,
  back_clearance    TEXT,
  pump_sr_no        TEXT,
  impeller_diameter TEXT,
  moc               TEXT,
  housing           TEXT,
  o_ring            TEXT,
  seal              TEXT,
  motor_sr_no       TEXT,
  full_closed_pressure TEXT,
  hp_rpm            TEXT,
  inlet_pipe_size   TEXT,
  amps              TEXT,
  outlet_pipe_size  TEXT,

  -- Performance readings, one entry per S.No row, stored as JSONB so the
  -- sheet can hold any number of rows. Shape:
  --   [ { "flow": "...", "pressure": "...", "current": "...",
  --       "r_phase": "...", "y_phase": "...", "b_phase": "...",
  --       "power": "..." } ]
  rows              JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Seal Observation block
  seal_installed       TEXT,
  seal_initial_startup TEXT,
  seal_while_running   TEXT,
  seal_switch_off      TEXT,
  seal_start_stop      TEXT,
  noise_level           TEXT,

  -- Footer signatures
  checked_by        TEXT,
  inspected_by      TEXT,

  created_by        UUID REFERENCES auth.users(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_test_report_product1_created_at
  ON public.test_report_product1(created_at DESC);

ALTER TABLE public.test_report_product1 ENABLE ROW LEVEL SECURITY;

CREATE POLICY "test_report_product1_select_authenticated" ON public.test_report_product1
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "test_report_product1_insert_authenticated" ON public.test_report_product1
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "test_report_product1_update_authenticated" ON public.test_report_product1
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS test_report_product1_updated_at ON public.test_report_product1;
CREATE TRIGGER test_report_product1_updated_at
  BEFORE UPDATE ON public.test_report_product1
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
