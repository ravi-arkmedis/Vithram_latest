-- ============================================================
-- Vithram Operating System - SER/R/02 Service Report Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "SER-R-02 Service Report" tab in Documents
-- (/dashboard/documents), matching the "SERVICE REPORT" paper form
-- (Doc No: SER/R/02) — customer/warranty details, nature-of-call
-- checkboxes, before/action/after narrative sections, and a customer
-- feedback rating table.
--
-- Brand new module — does not touch any existing table.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.service_reports (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  doc_no                 TEXT NOT NULL DEFAULT 'SER/R/02',
  rev_no                 TEXT NOT NULL DEFAULT '00',
  rev_date               TEXT NOT NULL DEFAULT '01.12.2022',

  -- Header block
  customer_name_address  TEXT,
  report_no              TEXT,
  report_date            TEXT,
  product                TEXT,

  -- Warranty (mutually exclusive checkboxes on the paper form)
  warranty_under         BOOLEAN NOT NULL DEFAULT FALSE,
  warranty_post          BOOLEAN NOT NULL DEFAULT FALSE,

  -- Nature of call checkboxes
  nature_complaint       BOOLEAN NOT NULL DEFAULT FALSE,
  nature_service_install BOOLEAN NOT NULL DEFAULT FALSE,
  nature_amc             BOOLEAN NOT NULL DEFAULT FALSE,
  nature_post_warranty   BOOLEAN NOT NULL DEFAULT FALSE,

  call_date              TEXT,
  call_time              TEXT,
  called_by              TEXT,

  -- Narrative sections
  problem_before         TEXT,
  action_taken           TEXT,
  condition_after        TEXT,

  closing_date           TEXT,
  closing_time           TEXT,

  -- Customer feedback ratings, one per question (1-5), stored as JSONB:
  --   [ { "question": "...", "rating": "4" }, ... ]
  feedback_ratings       JSONB NOT NULL DEFAULT '[]'::jsonb,
  feedback_total         TEXT,

  -- Footer
  service_engineer_name  TEXT,
  customer_sign_name     TEXT,
  designation            TEXT,

  created_by             UUID REFERENCES auth.users(id),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_service_reports_created_at
  ON public.service_reports(created_at DESC);

ALTER TABLE public.service_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "service_reports_select_authenticated" ON public.service_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "service_reports_insert_authenticated" ON public.service_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "service_reports_update_authenticated" ON public.service_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS service_reports_updated_at ON public.service_reports;
CREATE TRIGGER service_reports_updated_at
  BEFORE UPDATE ON public.service_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
