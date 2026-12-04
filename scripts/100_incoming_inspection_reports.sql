-- ============================================================
-- Vithram Operating System - QCD/R/02 Incoming Inspection Report Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "QCD-R-02 Incoming Inspection Report" tab in Documents
-- (/dashboard/documents), matching the "INCOMING INSPECTION REPORT"
-- paper form (Doc No: QCD/R/02) — a 3-row/3-pair key/value header grid,
-- a flat table of Parameters, Specification, Method of Inspection and
-- Observation columns 1-5 with Remarks, and an Accepted / Rejected /
-- Conditionally Accepted status with Inspected By / Approved By
-- signatures.
--
-- Purely additive — does not touch any existing table.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.incoming_inspection_reports (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's own
  -- reference — the printed form itself has no title field.
  title                  TEXT,
  doc_no                 TEXT NOT NULL DEFAULT 'QCD/R/02',
  rev_no                 TEXT NOT NULL DEFAULT '00',
  rev_date               TEXT NOT NULL DEFAULT '01.12.2022',

  supplier_name          TEXT,
  process_name           TEXT,
  date                   TEXT,
  part_no_drg_no         TEXT,
  dc_no_invoice_no       TEXT,
  dc_date_invoice_date   TEXT,
  part_name              TEXT,
  quantity_received      TEXT,
  sample_size            TEXT,

  -- Flat list — every row is one inspected parameter, stored as JSONB so
  -- a sheet can hold any number of rows. Shape:
  --   [ { "parameters": "...", "specification": "...",
  --       "method_of_inspection": "...", "obs_1": "...", ... "obs_5": "...",
  --       "remarks": "..." } ]
  rows                   JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- '', 'accepted', 'rejected', or 'conditionally_accepted'
  status                 TEXT NOT NULL DEFAULT '',
  inspected_by           TEXT,
  approved_by            TEXT,

  order_id               UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  created_by             UUID REFERENCES auth.users(id),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_incoming_inspection_reports_created_at
  ON public.incoming_inspection_reports(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_incoming_inspection_reports_order_id
  ON public.incoming_inspection_reports(order_id);

ALTER TABLE public.incoming_inspection_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "incoming_inspection_reports_select_authenticated" ON public.incoming_inspection_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "incoming_inspection_reports_insert_authenticated" ON public.incoming_inspection_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "incoming_inspection_reports_update_authenticated" ON public.incoming_inspection_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS incoming_inspection_reports_updated_at ON public.incoming_inspection_reports;
CREATE TRIGGER incoming_inspection_reports_updated_at
  BEFORE UPDATE ON public.incoming_inspection_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
