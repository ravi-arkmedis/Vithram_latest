-- ============================================================
-- Vithram Operating System - Special Process Validation Report Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "Special Process Validation Reports" tab in Documents
-- (/dashboard/documents), matching the "SPECIAL PROCESS VALIDATION
-- REPORT" paper form (Doc No: PRD/R/05) — Location/Date/Process/Faculty,
-- Component Description, Section I (Validation Parameters) and Section
-- II (Validation Parameter Set Details) with their nested Process/Product
-- Parameter groups, Conclusion, Next Validation Date, and Verified By /
-- Approved By.
--
-- This is a distinct, purely additive table from the existing
-- `special_process_validations` table used by the PRD-R-05 quick form
-- under Transaction Forms — neither is touched by the other.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.special_process_validation_reports (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_no                 TEXT NOT NULL DEFAULT 'PRD/R/05',
  rev_no                 TEXT NOT NULL DEFAULT '00',
  rev_date               TEXT,
  process_title          TEXT,
  location               TEXT,
  report_date            TEXT,
  process                TEXT,
  faculty                TEXT,
  component_description  TEXT,

  -- Section I: Validation Parameters. Shape:
  --   { "operator_label": "...", "operator_value": "...",
  --     "groups": [ { "group_label": "...", "items": [ { "label": "...", "value": "..." } ] } ] }
  section1               JSONB NOT NULL DEFAULT '{"operator_label":"","operator_value":"","groups":[]}'::jsonb,

  -- Section II: Validation Parameter Set Details. Same shape as section1.
  section2               JSONB NOT NULL DEFAULT '{"operator_label":"","operator_value":"","groups":[]}'::jsonb,

  conclusion             TEXT,
  next_validation_date   TEXT,
  verified_by            TEXT,
  approved_by            TEXT,

  -- Shared "Link to Order" selector used by every report tab in Documents
  -- Hub (excluding Transaction Forms and Reference Data). NULL = standalone.
  order_id               UUID REFERENCES public.orders(id) ON DELETE SET NULL,

  created_by             UUID REFERENCES auth.users(id),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_special_process_validation_reports_created_at
  ON public.special_process_validation_reports(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_special_process_validation_reports_order_id
  ON public.special_process_validation_reports(order_id);

ALTER TABLE public.special_process_validation_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "special_process_validation_reports_select_authenticated" ON public.special_process_validation_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "special_process_validation_reports_insert_authenticated" ON public.special_process_validation_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "special_process_validation_reports_update_authenticated" ON public.special_process_validation_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS special_process_validation_reports_updated_at ON public.special_process_validation_reports;
CREATE TRIGGER special_process_validation_reports_updated_at
  BEFORE UPDATE ON public.special_process_validation_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
