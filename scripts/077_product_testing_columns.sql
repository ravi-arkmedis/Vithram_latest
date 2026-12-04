-- ============================================================
-- Vithram Operating System - Product Testing (Assembly) support columns
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "Product Testing" page under Assembly
-- (/dashboard/assembly/product-testing), where a user first selects an
-- Order (OC) and a Product from that order, then fills in the same
-- "TST-R-01 Test Report - Product 1" and "TST-R-02 Hydro Test Report"
-- forms already available in Documents, scoped to that specific
-- order + product combination.
--
-- Purely additive:
--   - test_report_product1 gets order_id (it previously had none),
--     product_code and product_name.
--   - hydro_test_report_sheets (already has order_id) gets product_code
--     and product_name.
-- Existing rows are left untouched (new columns default to NULL, which
-- keeps meaning "not scoped to a specific product" — the existing
-- Documents tabs keep working exactly as before).
-- ============================================================

ALTER TABLE public.test_report_product1
  ADD COLUMN IF NOT EXISTS order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS product_code TEXT,
  ADD COLUMN IF NOT EXISTS product_name TEXT;

CREATE INDEX IF NOT EXISTS idx_test_report_product1_order_id
  ON public.test_report_product1(order_id);

ALTER TABLE public.hydro_test_report_sheets
  ADD COLUMN IF NOT EXISTS product_code TEXT,
  ADD COLUMN IF NOT EXISTS product_name TEXT;
