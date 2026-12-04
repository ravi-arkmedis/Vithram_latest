-- ============================================================
-- Vithram Operating System - PRD/R/01 Daily Production Plan cum
-- Report Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "PRD-R-01 Daily Production Plan cum Report" tab in
-- Documents (/dashboard/documents), matching the "DAILY PRODUCTION PLAN
-- CUM REPORT" paper form (Doc No: PRD/R/01) — Date, Operator Name,
-- Customer Name, Part Name, OC No.(or) PO.No, Operation, Planned Qty
-- (NOS), Actual Qty (Produced / Accepted), N.C Products in Qty
-- (Rejected / Rework), Running Time in HRS, Down Time in HRS, Reason,
-- Remarks.
--
-- Purely additive — does not touch any existing table, including the
-- unrelated `daily_production_reports` table used by the existing
-- "PRD-R-01 Daily Production Report" quick-entry form.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.daily_production_plan_reports (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's own
  -- reference (e.g. "Line 2 - Sep 2025") — the printed form itself has no
  -- title field, so this is left blank by default.
  title         TEXT,
  doc_no        TEXT NOT NULL DEFAULT 'PRD/R/01',
  rev_no        TEXT NOT NULL DEFAULT '00',
  rev_date      TEXT NOT NULL DEFAULT '01.12.2022',
  -- Flat list — every row is one day/operation entry, stored as JSONB so a
  -- report can hold any number of rows. Shape:
  --   [ { "entry_date": "...", "operator_name": "...", "customer_name": "...",
  --       "part_name": "...", "oc_po_no": "...", "operation": "...",
  --       "planned_qty": "...", "produced_qty": "...", "accepted_qty": "...",
  --       "rejected_qty": "...", "rework_qty": "...", "running_time_hrs": "...",
  --       "down_time_hrs": "...", "reason": "...", "remarks": "..." } ]
  rows          JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by    UUID REFERENCES auth.users(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_daily_production_plan_reports_created_at
  ON public.daily_production_plan_reports(created_at DESC);

ALTER TABLE public.daily_production_plan_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "daily_production_plan_reports_select_authenticated" ON public.daily_production_plan_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "daily_production_plan_reports_insert_authenticated" ON public.daily_production_plan_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "daily_production_plan_reports_update_authenticated" ON public.daily_production_plan_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS daily_production_plan_reports_updated_at ON public.daily_production_plan_reports;
CREATE TRIGGER daily_production_plan_reports_updated_at
  BEFORE UPDATE ON public.daily_production_plan_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
