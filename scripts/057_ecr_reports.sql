-- ============================================================
-- Vithram Operating System - Engineering Change Request (ECR) Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "Engineering Change Requests" screen (/dashboard/ecr),
-- matching the "ENGINEERING CHANGE REQUEST FORM" paper form.
-- Purely additive — does not touch any existing table.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.ecr_reports (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ecr_no                  TEXT NOT NULL UNIQUE,
  ecr_date                DATE NOT NULL DEFAULT CURRENT_DATE,
  ecr_raised_by           TEXT,
  nature_of_change_request TEXT,
  product_family          TEXT,
  product_size_variant    TEXT,
  part_name               TEXT,
  drawing_number_rev_no   TEXT,
  item_code               TEXT,
  type_of_request         TEXT,
  request_description     TEXT,
  ecr_approved_by         TEXT,
  ecr_approved_date       DATE,
  ecn_to_be_generated_by  TEXT,
  created_by              UUID REFERENCES auth.users(id),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ecr_reports_created_at
  ON public.ecr_reports(created_at DESC);

ALTER TABLE public.ecr_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ecr_reports_select_authenticated" ON public.ecr_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "ecr_reports_insert_authenticated" ON public.ecr_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "ecr_reports_update_authenticated" ON public.ecr_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS ecr_reports_updated_at ON public.ecr_reports;
CREATE TRIGGER ecr_reports_updated_at
  BEFORE UPDATE ON public.ecr_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
