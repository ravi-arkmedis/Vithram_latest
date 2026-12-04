-- ============================================================
-- Vithram Operating System - BOM Master: link to Product Master
-- Run this manually in your Supabase SQL editor.
--
-- Implements the module boundary described in the BOM Master spec:
--   Product Master -> Product BOM and Rev No -> BOM Line -> Inventory Item Code
--
-- Adds a proper reference from bom_master to product_master, and enforces
-- that Rev No is unique per Product (only once a BOM is linked to a Product
-- Master record — legacy BOMs saved before this migration keep working with
-- product_id = NULL and are exempt from the uniqueness rule until re-linked).
--
-- Purely additive — does not touch any existing column, row, or screen.
-- ============================================================

ALTER TABLE public.bom_master
  ADD COLUMN IF NOT EXISTS product_id UUID REFERENCES public.product_master(id);

CREATE INDEX IF NOT EXISTS idx_bom_master_product_id
  ON public.bom_master(product_id);

-- Rev No must be unique per Product.
CREATE UNIQUE INDEX IF NOT EXISTS uq_bom_master_product_rev
  ON public.bom_master(product_id, rev_no)
  WHERE product_id IS NOT NULL;
