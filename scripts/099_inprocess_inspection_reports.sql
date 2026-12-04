-- ============================================================
-- Vithram Operating System - QCD/R/03 Inprocess Inspection Report Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "QCD-R-03 Inprocess Inspection Report" tab in Documents
-- (/dashboard/documents), matching the "INPROCESS INSPECTION REPORT"
-- paper form (Doc No: QCD/R/03) — a 3-row/4-pair key/value header grid,
-- a Dimensional Inspection section and a Visual Inspection section
-- (each with Sl.No, Description, Drg.Specification, Inspection Method,
-- 1st Off Inspection x2, Observations x10 columns), an Inspection Result
-- field, and the Operator/Production I.C/QC I.C sign-off block with a
-- Status of Inspection (Accepted / CA / Rejected) selector.
--
-- Purely additive — does not touch any existing table.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.inprocess_inspection_reports (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's own
  -- reference — the printed form itself has no title field.
  title                TEXT,
  doc_no               TEXT NOT NULL DEFAULT 'QCD/R/03',
  rev_no               TEXT NOT NULL DEFAULT '00',
  rev_date             TEXT NOT NULL DEFAULT '01.12.2022',

  date                 TEXT,
  part_no_name         TEXT,
  production_qty       TEXT,
  jo_wo_ref_no         TEXT,
  shift                TEXT,
  tool_no_drawing_no   TEXT,
  accepted_qty         TEXT,
  operator_name        TEXT,
  machine_name_no      TEXT,
  process_name_no      TEXT,
  rejection_qty        TEXT,
  rework_qty           TEXT,

  -- Each is a flat list of inspection entries, stored as JSONB so a sheet
  -- can hold any number of rows. Shape (identical for both sections):
  --   [ { "description": "...", "drg_specification": "...",
  --       "inspection_method": "...", "first_off_1": "...",
  --       "first_off_2": "...", "obs_1": "...", ... "obs_10": "..." } ]
  dimensional_rows     JSONB NOT NULL DEFAULT '[]'::jsonb,
  visual_rows          JSONB NOT NULL DEFAULT '[]'::jsonb,

  inspection_result    TEXT,
  operator_sign        TEXT,
  production_ic_sign   TEXT,
  qc_ic_sign           TEXT,
  remarks              TEXT,
  -- '', 'accepted', 'ca', or 'rejected'
  status               TEXT NOT NULL DEFAULT '',

  order_id             UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  created_by           UUID REFERENCES auth.users(id),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inprocess_inspection_reports_created_at
  ON public.inprocess_inspection_reports(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inprocess_inspection_reports_order_id
  ON public.inprocess_inspection_reports(order_id);

ALTER TABLE public.inprocess_inspection_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "inprocess_inspection_reports_select_authenticated" ON public.inprocess_inspection_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "inprocess_inspection_reports_insert_authenticated" ON public.inprocess_inspection_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "inprocess_inspection_reports_update_authenticated" ON public.inprocess_inspection_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS inprocess_inspection_reports_updated_at ON public.inprocess_inspection_reports;
CREATE TRIGGER inprocess_inspection_reports_updated_at
  BEFORE UPDATE ON public.inprocess_inspection_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
