-- ============================================================
-- Vithram Operating System - Flash Reports Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "Flash Reports" screen (/dashboard/flash-reports),
-- matching the "VITHRAM INDIA - FLASH REPORT" (Format No: QCD/R/09) form.
-- Purely additive — does not touch any existing table.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.flash_reports (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fr_no                 TEXT NOT NULL UNIQUE,
  report_date           DATE NOT NULL DEFAULT CURRENT_DATE,
  part_name             TEXT,
  part_no_rev_no        TEXT,
  supplier_name         TEXT,
  defect_qty_lot_qty    TEXT,
  product_group         TEXT,
  dc_number_ref_number  TEXT,
  issue_details         TEXT,
  request_by            TEXT,
  approved_by           TEXT,
  remarks               TEXT,
  created_by            UUID REFERENCES auth.users(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_flash_reports_created_at
  ON public.flash_reports(created_at DESC);

ALTER TABLE public.flash_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "flash_reports_select_authenticated" ON public.flash_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "flash_reports_insert_authenticated" ON public.flash_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "flash_reports_update_authenticated" ON public.flash_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS flash_reports_updated_at ON public.flash_reports;
CREATE TRIGGER flash_reports_updated_at
  BEFORE UPDATE ON public.flash_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
