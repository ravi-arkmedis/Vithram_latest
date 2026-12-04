-- ============================================================
-- Vithram Operating System - BOM HG File Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "BOM HG File" tab in Documents (/dashboard/documents),
-- matching the "Part List For <item>" paper BOM form — Pos. No., Part
-- Name, Drawing No., Drawing Reviewed Date, Dimension, Material, Qty,
-- UOM, with INHOUSE / B/O source style section-banner rows in between.
--
-- Purely additive — does not touch any existing table or screen.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.bom_hg_file_reports (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- "Part List For <item_name>" — the item/product this BOM is for.
  item_name    TEXT,
  doc_no       TEXT,
  rev_no       TEXT,
  rev_date     TEXT,
  report_date  TEXT,

  -- Ordered list — each entry is either a section-banner row
  -- ({ "kind": "section", "label": "INHOUSE" }) or an item row
  -- ({ "kind": "item", "pos_no", "part_name", "drawing_no",
  --    "drawing_reviewed_date", "dimension", "material", "qty", "uom",
  --    "emphasis": "none" | "red" | "blue" }), stored as JSONB so a sheet
  -- can hold any number of rows in any order.
  rows         JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Shared "Link to Order" selector used by every report tab in Documents
  -- Hub (excluding Transaction Forms and Reference Data). NULL = standalone.
  order_id     UUID REFERENCES public.orders(id) ON DELETE SET NULL,

  created_by   UUID REFERENCES auth.users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bom_hg_file_reports_created_at
  ON public.bom_hg_file_reports(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bom_hg_file_reports_order_id
  ON public.bom_hg_file_reports(order_id);

ALTER TABLE public.bom_hg_file_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "bom_hg_file_reports_select_authenticated" ON public.bom_hg_file_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "bom_hg_file_reports_insert_authenticated" ON public.bom_hg_file_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "bom_hg_file_reports_update_authenticated" ON public.bom_hg_file_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS bom_hg_file_reports_updated_at ON public.bom_hg_file_reports;
CREATE TRIGGER bom_hg_file_reports_updated_at
  BEFORE UPDATE ON public.bom_hg_file_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
