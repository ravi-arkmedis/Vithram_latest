-- =============================================================================
-- BOM Explosion Tables
-- Run in Supabase SQL Editor AFTER inventory-master.sql AND 014_inventory_product_links.sql
-- =============================================================================

-- ─── order_bom ───────────────────────────────────────────────────────────────
-- One row per order. Stores the BOM header snapshot created when an order is placed.
CREATE TABLE IF NOT EXISTS public.order_bom (
  id                 UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id           UUID          NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id         UUID          REFERENCES public.product_master(id) ON DELETE SET NULL,
  product_code       TEXT,
  product_name       TEXT,
  order_qty          NUMERIC(18,3) NOT NULL DEFAULT 1,
  uom                TEXT          NOT NULL DEFAULT 'Nos',
  created_by         UUID          REFERENCES auth.users(id),
  created_at         TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  UNIQUE(order_id)
);

ALTER TABLE public.order_bom ENABLE ROW LEVEL SECURITY;

CREATE POLICY "order_bom_read"
  ON public.order_bom FOR SELECT TO authenticated USING (true);
CREATE POLICY "order_bom_insert"
  ON public.order_bom FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "order_bom_update"
  ON public.order_bom FOR UPDATE TO authenticated USING (true);

-- ─── order_bom_items ─────────────────────────────────────────────────────────
-- One row per component in the BOM tree.
-- parent_bom_item_id = NULL means it is a direct child of the finished good (level 1).
-- Snapshot columns (item_code, item_name, uom_abbr) are copied at BOM creation time
-- so the BOM remains accurate even if the inventory item is later edited.
CREATE TABLE IF NOT EXISTS public.order_bom_items (
  id                   UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  order_bom_id         UUID          NOT NULL REFERENCES public.order_bom(id) ON DELETE CASCADE,
  parent_bom_item_id   UUID          REFERENCES public.order_bom_items(id) ON DELETE CASCADE,
  inventory_item_id    UUID          REFERENCES public.inventory_items(id) ON DELETE SET NULL,

  -- Snapshot fields (copied from inventory_items at BOM creation time)
  item_code            TEXT          NOT NULL,
  item_name            TEXT          NOT NULL,
  bom_level            INT           NOT NULL DEFAULT 1,   -- 0 = finished good root
  uom_abbr             TEXT,
  preferred_method     TEXT,

  -- Quantities (calculated at BOM creation time, refreshable later)
  required_qty         NUMERIC(18,3) NOT NULL DEFAULT 0,
  available_qty        NUMERIC(18,3) NOT NULL DEFAULT 0,
  reserved_qty         NUMERIC(18,3) NOT NULL DEFAULT 0,
  shortage_qty         NUMERIC(18,3) NOT NULL DEFAULT 0,

  -- Status: available | shortage | to_be_built | to_be_procured
  status               TEXT          NOT NULL DEFAULT 'available',

  created_at           TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

ALTER TABLE public.order_bom_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "order_bom_items_read"
  ON public.order_bom_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "order_bom_items_insert"
  ON public.order_bom_items FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "order_bom_items_update"
  ON public.order_bom_items FOR UPDATE TO authenticated USING (true);

-- ─── Indexes ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_order_bom_order_id
  ON public.order_bom (order_id);

CREATE INDEX IF NOT EXISTS idx_order_bom_items_bom_id
  ON public.order_bom_items (order_bom_id);

CREATE INDEX IF NOT EXISTS idx_order_bom_items_parent
  ON public.order_bom_items (parent_bom_item_id);

CREATE INDEX IF NOT EXISTS idx_order_bom_items_inv_item
  ON public.order_bom_items (inventory_item_id);
