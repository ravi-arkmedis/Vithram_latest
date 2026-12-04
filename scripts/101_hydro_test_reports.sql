-- ============================================================
-- Vithram Operating System - TST/R/02 Hydro Test Report Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "TST-R-02 Hydro Test Report" tab in Documents
-- (/dashboard/documents), matching the "TEST REPORT - HYDRO TEST" paper
-- form (Doc No: TST/R/02) — a Pump Model/Pump Type and Total Qty/Inspected
-- Qty/Spec/Time Duration key-value grid, a "Testing Medium - Water"
-- banner, a Sl.No/Pressure(Bar)/Time Duration/Remarks table, and the
-- Remarks/Special/Tested By footer.
--
-- NOTE: named "hydro_test_report_sheets" (not "hydro_test_reports") on
-- purpose — an unrelated "hydro_test_reports" table with a completely
-- different column set already exists from 047_documents.sql, backing
-- the older "TST-R-02" entry under the Transaction Forms tab. Reusing
-- that name here would either fail or, worse, silently no-op the
-- CREATE TABLE (IF NOT EXISTS) against the wrong schema.
--
-- Purely additive — does not touch any existing table.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.hydro_test_report_sheets (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's own
  -- reference — the printed form itself has no title field.
  title                TEXT,
  doc_no               TEXT NOT NULL DEFAULT 'TST/R/02',
  rev_no               TEXT NOT NULL DEFAULT '00',
  rev_date             TEXT NOT NULL DEFAULT '01.12.2022',

  pump_model           TEXT,
  pump_type            TEXT,
  total_qty            TEXT,
  inspected_qty        TEXT,
  spec                 TEXT,
  time_duration_spec   TEXT,

  -- Flat list of pressure-schedule entries, stored as JSONB so the sheet
  -- can hold any number of rows. Shape:
  --   [ { "pressure_bar": "...", "time_duration": "...", "remarks": "..." } ]
  rows                 JSONB NOT NULL DEFAULT '[]'::jsonb,

  remarks              TEXT,
  special              TEXT,
  tested_by            TEXT,

  order_id             UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  created_by           UUID REFERENCES auth.users(id),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hydro_test_report_sheets_created_at
  ON public.hydro_test_report_sheets(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_hydro_test_report_sheets_order_id
  ON public.hydro_test_report_sheets(order_id);

ALTER TABLE public.hydro_test_report_sheets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "hydro_test_report_sheets_select_authenticated" ON public.hydro_test_report_sheets
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "hydro_test_report_sheets_insert_authenticated" ON public.hydro_test_report_sheets
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "hydro_test_report_sheets_update_authenticated" ON public.hydro_test_report_sheets
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS hydro_test_report_sheets_updated_at ON public.hydro_test_report_sheets;
CREATE TRIGGER hydro_test_report_sheets_updated_at
  BEFORE UPDATE ON public.hydro_test_report_sheets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
