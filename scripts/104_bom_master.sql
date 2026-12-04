-- ============================================================
-- Vithram Operating System - BOM Master Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "BOM Master" screen under the Inventory module
-- (/dashboard/bom-master). This is standalone MASTER DATA per
-- product/item — one Bill of Materials per product, independent of
-- any specific order — matching the "Part List For <item>" paper BOM
-- form (Pos. No., Part Name, Drawing No., Drawing Reviewed Date,
-- Dimension, Material, Qty, UOM). Rows can be filled in manually or
-- imported in bulk from an uploaded Excel/CSV file.
--
-- Purely additive — does not touch any existing table or screen.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.bom_master (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- "Part List For <product_name>" — the item/product this BOM is for.
  product_name TEXT NOT NULL,
  product_code TEXT,

  doc_no       TEXT,
  rev_no       TEXT,
  report_date  TEXT,
  rev_date     TEXT,

  -- Each entry: { pos_no, part_name, drawing_no, drawing_reviewed_date,
  -- dimension, material, qty, uom }, stored as JSONB so a BOM can hold
  -- any number of part rows, whether typed in manually or imported from
  -- an uploaded Excel/CSV file.
  rows         JSONB NOT NULL DEFAULT '[]'::jsonb,

  created_by   UUID REFERENCES auth.users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bom_master_created_at
  ON public.bom_master(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bom_master_product_code
  ON public.bom_master(product_code);

ALTER TABLE public.bom_master ENABLE ROW LEVEL SECURITY;

CREATE POLICY "bom_master_select_authenticated" ON public.bom_master
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "bom_master_insert_authenticated" ON public.bom_master
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "bom_master_update_authenticated" ON public.bom_master
  FOR UPDATE USING (auth.uid() IS NOT NULL);

CREATE POLICY "bom_master_delete_authenticated" ON public.bom_master
  FOR DELETE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS bom_master_updated_at ON public.bom_master;
CREATE TRIGGER bom_master_updated_at
  BEFORE UPDATE ON public.bom_master
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
