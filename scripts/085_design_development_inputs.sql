-- ============================================================
-- Vithram Operating System - DES/R/03 Design & Development Inputs Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "DES-R-03R Design & Development Inputs" tab in Documents
-- (/dashboard/documents), matching the "DESIGN & DEVELOPMENT INPUTS"
-- paper form (Doc No: DES/R/03) — Customer Name, Product Name, Product
-- Description, the S.No / Description / Input Data details / Remarks
-- table, and the Prepared by / Verified for adequacy & approved by
-- footer.
--
-- Purely additive — does NOT touch the existing `design_inputs` table
-- (backs the separate quick-entry "DES-R-03R Design Inputs" option in
-- the Documents > Transaction Forms dropdown / DesignInputForm +
-- /api/documents/design/inputs). That form/table is left completely
-- untouched.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.design_development_inputs_reports (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's own
  -- reference — the printed form itself has no title field.
  title                 TEXT,
  doc_no                TEXT NOT NULL DEFAULT 'DES/R/03',
  rev_no                TEXT NOT NULL DEFAULT '00',
  rev_date              TEXT NOT NULL DEFAULT '01.12.2022',

  customer_name         TEXT,
  product_name          TEXT,
  product_description   TEXT,

  prepared_by           TEXT,
  verified_by           TEXT,

  -- Flat list — every row is one requirement entry, stored as JSONB so a
  -- sheet can hold any number of rows. Shape:
  --   [ { "description": "...", "input_data_details": "...",
  --       "remarks": "..." } ]
  rows                  JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Shared "Link to Order" selector used by every report tab in Documents
  -- Hub (excluding Transaction Forms and Reference Data). NULL = standalone.
  order_id              UUID REFERENCES public.orders(id) ON DELETE SET NULL,

  created_by            UUID REFERENCES auth.users(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_design_development_inputs_reports_created_at
  ON public.design_development_inputs_reports(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_design_development_inputs_reports_order_id
  ON public.design_development_inputs_reports(order_id);

ALTER TABLE public.design_development_inputs_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "design_development_inputs_reports_select_authenticated" ON public.design_development_inputs_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "design_development_inputs_reports_insert_authenticated" ON public.design_development_inputs_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "design_development_inputs_reports_update_authenticated" ON public.design_development_inputs_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS design_development_inputs_reports_updated_at ON public.design_development_inputs_reports;
CREATE TRIGGER design_development_inputs_reports_updated_at
  BEFORE UPDATE ON public.design_development_inputs_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
