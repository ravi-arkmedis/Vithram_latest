-- =============================================================================
-- Inventory Master: Product-Item Links + Column Additions
-- Run this in your Supabase SQL Editor AFTER inventory-master.sql has been run.
-- =============================================================================

-- ─── Add new columns to inventory_items ──────────────────────────────────────
ALTER TABLE public.inventory_items
  ADD COLUMN IF NOT EXISTS unit_price  NUMERIC(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS supplier    TEXT;

-- ─── Product-Item Links ───────────────────────────────────────────────────────
-- One product can have many items linked to it (and one item can belong to
-- multiple products).  quantity = how many of this item the product needs.
CREATE TABLE IF NOT EXISTS public.product_item_links (
  id          UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id  UUID          NOT NULL REFERENCES public.product_master(id) ON DELETE CASCADE,
  item_id     UUID          NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  quantity    NUMERIC(18,3) NOT NULL DEFAULT 1,
  notes       TEXT,
  created_by  UUID          REFERENCES auth.users(id),
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  UNIQUE(product_id, item_id)
);

-- ─── Row Level Security ───────────────────────────────────────────────────────
ALTER TABLE public.product_item_links ENABLE ROW LEVEL SECURITY;

CREATE POLICY "product_item_links_read"
  ON public.product_item_links FOR SELECT TO authenticated USING (true);

CREATE POLICY "product_item_links_insert"
  ON public.product_item_links FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "product_item_links_delete"
  ON public.product_item_links FOR DELETE TO authenticated USING (true);

-- ─── Indexes ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_pil_product_id
  ON public.product_item_links (product_id);

CREATE INDEX IF NOT EXISTS idx_pil_item_id
  ON public.product_item_links (item_id);

CREATE INDEX IF NOT EXISTS idx_inv_items_parent_id
  ON public.inventory_items (parent_id);

CREATE INDEX IF NOT EXISTS idx_inv_items_item_type_id
  ON public.inventory_items (item_type_id);

CREATE INDEX IF NOT EXISTS idx_inv_items_category_id
  ON public.inventory_items (category_id);

CREATE INDEX IF NOT EXISTS idx_inv_items_store_location_id
  ON public.inventory_items (store_location_id);
