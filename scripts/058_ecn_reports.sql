-- ============================================================
-- Vithram Operating System - Engineering Change Note (ECN) Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "Engineering Change Notes" screen (/dashboard/ecn),
-- matching the "DESIGN & DEVELOPMENT CHANGES NOTE" paper form
-- (Doc No: DES/R/08).
-- Purely additive — does not touch any existing table.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.ecn_reports (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ecn_no                      TEXT NOT NULL UNIQUE,
  ecn_date                    DATE NOT NULL DEFAULT CURRENT_DATE,
  customer_name               TEXT,
  project_no                  TEXT,
  project_description         TEXT,
  customer_name_unit          TEXT,
  part_drg_no                 TEXT,
  part_description            TEXT,
  latest_amendment_level_date TEXT,
  reason_drawing_modification TEXT,
  -- "Decision on Existing Level Parts" table — fixed 4 rows in the paper
  -- form (component stock, subcontractor orders, decision, drawing status)
  action_1_present_status     TEXT, -- Component In-process stock
  action_2_present_status     TEXT, -- On orders with Subcontractors (Including in Transit)
  existing_stock_decision     TEXT, -- Existing stock can be used or not
  drawing_status              TEXT, -- Returned to Customer / Obsolete & retained / Destroyed
  -- "Action plan on Latest Drg. Level received" table — fixed 4 rows
  feasibility_study_target    DATE,
  feasibility_study_actual    DATE,
  subcontractor_dev_target    DATE,
  subcontractor_dev_actual    DATE,
  test_plan_correction_target DATE,
  test_plan_correction_actual DATE,
  first_supply_target         DATE,
  first_supply_actual         DATE,
  authorized_signatory        TEXT,
  signatory_date              DATE,
  created_by                  UUID REFERENCES auth.users(id),
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ecn_reports_created_at
  ON public.ecn_reports(created_at DESC);

ALTER TABLE public.ecn_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ecn_reports_select_authenticated" ON public.ecn_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "ecn_reports_insert_authenticated" ON public.ecn_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "ecn_reports_update_authenticated" ON public.ecn_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS ecn_reports_updated_at ON public.ecn_reports;
CREATE TRIGGER ecn_reports_updated_at
  BEFORE UPDATE ON public.ecn_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
