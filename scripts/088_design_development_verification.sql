-- ============================================================
-- Vithram Operating System - DES/R/06 Design & Development
-- Verification Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "DES-R-06R Design & Development Verification" tab in
-- Documents (/dashboard/documents), matching the "DESIGN & DEVELOPMENT
-- VERIFICATION" paper form (Doc No: DES/R/06) — Customer Name, Product
-- Name, Product Description, the S. No. / Design Input Requirements /
-- Design Output Requirements / Verification Results / Action Plan
-- table, and the "by:" / "Verification approved by:" footer.
--
-- Purely additive — does NOT touch the existing
-- `design_verification_reference` table (backs the separate read-only
-- "DES-R-06R Design Verification" option in the Documents > Reference
-- Data dropdown / DesignVerificationReference). That table/screen is
-- left completely untouched.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.design_development_verification_reports (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's own
  -- reference — the printed form itself has no title field.
  title                 TEXT,
  doc_no                TEXT NOT NULL DEFAULT 'DES/R/06',
  rev_no                TEXT NOT NULL DEFAULT '00',
  rev_date              TEXT NOT NULL DEFAULT '01.12.2022',

  customer_name         TEXT,
  product_name          TEXT,
  product_description   TEXT,

  verified_by           TEXT,
  approved_by           TEXT,

  -- Flat list — every row is one verification item, stored as JSONB so a
  -- sheet can hold any number of rows. Shape:
  --   [ { "design_input_requirements": "...",
  --       "design_output_requirements": "...",
  --       "verification_results": "...", "action_plan": "..." } ]
  rows                  JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Shared "Link to Order" selector used by every report tab in Documents
  -- Hub (excluding Transaction Forms and Reference Data). NULL = standalone.
  order_id              UUID REFERENCES public.orders(id) ON DELETE SET NULL,

  created_by            UUID REFERENCES auth.users(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_design_development_verification_reports_created_at
  ON public.design_development_verification_reports(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_design_development_verification_reports_order_id
  ON public.design_development_verification_reports(order_id);

ALTER TABLE public.design_development_verification_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "design_development_verification_reports_select_authenticated" ON public.design_development_verification_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "design_development_verification_reports_insert_authenticated" ON public.design_development_verification_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "design_development_verification_reports_update_authenticated" ON public.design_development_verification_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS design_development_verification_reports_updated_at ON public.design_development_verification_reports;
CREATE TRIGGER design_development_verification_reports_updated_at
  BEFORE UPDATE ON public.design_development_verification_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
