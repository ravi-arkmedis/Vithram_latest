-- ============================================================
-- Vithram Operating System - DES/R/02 Design & Development Planning Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "DES-R-02R Design & Development Planning" tab in
-- Documents (/dashboard/documents), matching the "DESIGN & DEVELOPMENT
-- PLANNING" paper form (Doc No: DES/R/02) — Customer Name, Project no.,
-- Project Description, and the Activity x Month/Week Gantt-style grid
-- (SN, Activity, RESP, one PLAN row + one ACT row of checkboxes per week
-- across April-September).
--
-- Purely additive — does NOT touch the existing `design_plans` table
-- (backs the separate quick-entry "DES-R-02R Design Planning" option in
-- the Documents > Transaction Forms dropdown / DesignPlanningForm +
-- /api/documents/design/planning). That form/table is left completely
-- untouched.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.design_development_planning_reports (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's own
  -- reference — the printed form itself has no title field.
  title                TEXT,
  doc_no               TEXT NOT NULL DEFAULT 'DES/R/02',
  rev_no               TEXT NOT NULL DEFAULT '00',
  rev_date             TEXT NOT NULL DEFAULT '01.12.2022',

  customer_name        TEXT,
  project_no           TEXT,
  project_date         TEXT,
  project_description  TEXT,

  -- Flat list — every row is one activity, stored as JSONB so a sheet can
  -- hold any number of activities. Shape:
  --   [ { "activity": "...", "resp": "...",
  --       "weeks": { "APRIL-1": { "plan": true, "act": false }, ... } } ]
  rows                 JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Shared "Link to Order" selector used by every report tab in Documents
  -- Hub (excluding Transaction Forms and Reference Data). NULL = standalone.
  order_id             UUID REFERENCES public.orders(id) ON DELETE SET NULL,

  created_by           UUID REFERENCES auth.users(id),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_design_development_planning_reports_created_at
  ON public.design_development_planning_reports(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_design_development_planning_reports_order_id
  ON public.design_development_planning_reports(order_id);

ALTER TABLE public.design_development_planning_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "design_development_planning_reports_select_authenticated" ON public.design_development_planning_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "design_development_planning_reports_insert_authenticated" ON public.design_development_planning_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "design_development_planning_reports_update_authenticated" ON public.design_development_planning_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS design_development_planning_reports_updated_at ON public.design_development_planning_reports;
CREATE TRIGGER design_development_planning_reports_updated_at
  BEFORE UPDATE ON public.design_development_planning_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
