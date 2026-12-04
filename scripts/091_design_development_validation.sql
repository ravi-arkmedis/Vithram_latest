-- ============================================================
-- Vithram Operating System - DES/R/07 Design & Development
-- Validation Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "DES-R-07R Design & Development Validation" tab in
-- Documents (/dashboard/documents), matching the "DESIGN & DEVELOPMENT
-- VALIDATION" paper form (Doc No: DES/R/07) — Customer Name, Product
-- Name, Product Description, the S. No. / Validation-Test / Results /
-- Remarks table, and the "Validation carried out by:" / "Validation
-- approved by:" footer.
--
-- Purely additive — does NOT touch the existing
-- `design_validation_reference` table (backs the separate read-only
-- "DES-R-07R Design Validation" option in the Documents > Reference
-- Data dropdown / DesignValidationReference). That table/screen is
-- left completely untouched.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.design_development_validation_reports (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's own
  -- reference — the printed form itself has no title field.
  title                       TEXT,
  doc_no                      TEXT NOT NULL DEFAULT 'DES/R/07',
  rev_no                      TEXT NOT NULL DEFAULT '00',
  rev_date                    TEXT NOT NULL DEFAULT '01.12.2022',

  customer_name               TEXT,
  product_name                TEXT,
  product_description         TEXT,

  validation_carried_out_by   TEXT,
  approved_by                 TEXT,

  -- Flat list — every row is one validation/test item, stored as JSONB so a
  -- sheet can hold any number of rows. Shape:
  --   [ { "validation_test": "...", "results": "...", "remarks": "..." } ]
  rows                        JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Shared "Link to Order" selector used by every report tab in Documents
  -- Hub (excluding Transaction Forms and Reference Data). NULL = standalone.
  order_id                    UUID REFERENCES public.orders(id) ON DELETE SET NULL,

  created_by                  UUID REFERENCES auth.users(id),
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_design_development_validation_reports_created_at
  ON public.design_development_validation_reports(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_design_development_validation_reports_order_id
  ON public.design_development_validation_reports(order_id);

ALTER TABLE public.design_development_validation_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "design_development_validation_reports_select_authenticated" ON public.design_development_validation_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "design_development_validation_reports_insert_authenticated" ON public.design_development_validation_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "design_development_validation_reports_update_authenticated" ON public.design_development_validation_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS design_development_validation_reports_updated_at ON public.design_development_validation_reports;
CREATE TRIGGER design_development_validation_reports_updated_at
  BEFORE UPDATE ON public.design_development_validation_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
