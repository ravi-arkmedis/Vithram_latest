-- ============================================================
-- Vithram Operating System - MKT/D/01 List of Products Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "MKT-D-01 List of Products" tab in Documents
-- (/dashboard/documents), matching the "LIST OF PRODUCTS" paper form
-- (Doc No: MKT/D/01) — S.No., Description, Products, Raw Material Used,
-- Remarks, plus Prepared By / Approved By footer.
--
-- Purely additive — does NOT touch the existing `products` reference
-- table (ProductsReference.tsx) which backs the separate "MKT-D-01
-- Products List" master-data lookup under Documents > Reference Data.
-- That table/screen is left completely untouched.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.list_of_products_reports (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's own
  -- reference — the printed form itself has no title field.
  title        TEXT,
  doc_no       TEXT NOT NULL DEFAULT 'MKT/D/01',
  rev_no       TEXT NOT NULL DEFAULT '00',
  rev_date     TEXT NOT NULL DEFAULT '01.12.2022',

  prepared_by  TEXT,
  approved_by  TEXT,

  -- Flat list — every row is one product entry, stored as JSONB so a
  -- sheet can hold any number of rows. Shape:
  --   [ { "description": "...", "products": "...",
  --       "raw_material_used": "...", "remarks": "..." } ]
  rows         JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Shared "Link to Order" selector used by every report tab in Documents
  -- Hub (excluding Transaction Forms and Reference Data). NULL = standalone.
  order_id     UUID REFERENCES public.orders(id) ON DELETE SET NULL,

  created_by   UUID REFERENCES auth.users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_list_of_products_reports_created_at
  ON public.list_of_products_reports(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_list_of_products_reports_order_id
  ON public.list_of_products_reports(order_id);

ALTER TABLE public.list_of_products_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "list_of_products_reports_select_authenticated" ON public.list_of_products_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "list_of_products_reports_insert_authenticated" ON public.list_of_products_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "list_of_products_reports_update_authenticated" ON public.list_of_products_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS list_of_products_reports_updated_at ON public.list_of_products_reports;
CREATE TRIGGER list_of_products_reports_updated_at
  BEFORE UPDATE ON public.list_of_products_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
