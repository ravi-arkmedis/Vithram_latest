-- ============================================================
-- Vithram Operating System - QCD/R/04 Final Inspection Report Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "QCD-R-04 Final Inspection Report" tab in Documents
-- (/dashboard/documents), matching the "FINAL INSPECTION REPORT" paper
-- form (Doc No: QCD/R/04) — a Customer/PO-OC No/Inv No, Part Name/Part
-- No/Inv Date and Date of Inspection/Sample Size header grid, an
-- A) Dimensional Inspection and a B) Visual section (each with Sl.No,
-- Parameters, Specification, Method of Inspection, Observation x5 and
-- Result columns), an NC Details (Accepted/Rejected/Rework Qty) block
-- with a Result (Accepted/Rejected/Suspected) selector, and the
-- Inspector/Approval sign-off row.
--
-- Purely additive — does not touch any existing table.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.final_inspection_reports (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's own
  -- reference — the printed form itself has no title field.
  title                TEXT,
  doc_no               TEXT NOT NULL DEFAULT 'QCD/R/04',
  rev_no               TEXT NOT NULL DEFAULT '00',
  rev_date             TEXT NOT NULL DEFAULT '01.12.2022',

  customer             TEXT,
  po_oc_no             TEXT,
  inv_no               TEXT,
  part_name            TEXT,
  part_no              TEXT,
  inv_date             TEXT,
  date_of_inspection   TEXT,
  sample_size          TEXT,

  -- Each is a flat list of inspection entries, stored as JSONB so a sheet
  -- can hold any number of rows. Shape (identical for both sections):
  --   [ { "parameter": "...", "specification": "...", "method": "...",
  --       "obs_1": "...", ... "obs_5": "...", "result": "..." } ]
  dimensional_rows     JSONB NOT NULL DEFAULT '[]'::jsonb,
  visual_rows          JSONB NOT NULL DEFAULT '[]'::jsonb,

  nc_accepted_qty      TEXT,
  nc_rejected_qty      TEXT,
  nc_rework_qty        TEXT,
  -- '', 'accepted', 'rejected', or 'suspected'
  result_status        TEXT NOT NULL DEFAULT '',

  inspector_sign       TEXT,
  approval_sign        TEXT,
  remarks              TEXT,

  order_id             UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  created_by           UUID REFERENCES auth.users(id),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_final_inspection_reports_created_at
  ON public.final_inspection_reports(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_final_inspection_reports_order_id
  ON public.final_inspection_reports(order_id);

ALTER TABLE public.final_inspection_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "final_inspection_reports_select_authenticated" ON public.final_inspection_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "final_inspection_reports_insert_authenticated" ON public.final_inspection_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "final_inspection_reports_update_authenticated" ON public.final_inspection_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS final_inspection_reports_updated_at ON public.final_inspection_reports;
CREATE TRIGGER final_inspection_reports_updated_at
  BEFORE UPDATE ON public.final_inspection_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
