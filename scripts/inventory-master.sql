-- =============================================================================
-- Inventory Master Migration
-- Run this in your Supabase SQL Editor (or psql) once before using the form.
-- =============================================================================

-- ─── Lookup: Item Types ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS inventory_item_types (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT        NOT NULL UNIQUE,
  sort_order  INT         NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO inventory_item_types (name, sort_order) VALUES
  ('Raw Material',           1),
  ('In-House Component',     2),
  ('Bought-Out Component',   3),
  ('Finished Component',     4),
  ('Consumable',             5),
  ('Packing Material',       6)
ON CONFLICT (name) DO NOTHING;

-- ─── Lookup: Categories ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS inventory_categories (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT        NOT NULL UNIQUE,
  sort_order  INT         NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO inventory_categories (name, sort_order) VALUES
  ('Mechanical',          1),
  ('Electrical',          2),
  ('Hydraulic',           3),
  ('Fasteners',           4),
  ('Seals & Gaskets',     5),
  ('Bearings',            6),
  ('Castings & Forgings', 7),
  ('Packing & Packaging', 8)
ON CONFLICT (name) DO NOTHING;

-- ─── Lookup: Units of Measure ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS inventory_uoms (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name         TEXT        NOT NULL UNIQUE,
  abbreviation TEXT,
  sort_order   INT         NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO inventory_uoms (name, abbreviation, sort_order) VALUES
  ('Numbers',    'Nos',  1),
  ('Kilograms',  'Kg',   2),
  ('Litres',     'Ltr',  3),
  ('Metres',     'Mtr',  4),
  ('Box',        'Box',  5),
  ('Set',        'Set',  6),
  ('Pieces',     'Pcs',  7),
  ('Roll',       'Roll', 8)
ON CONFLICT (name) DO NOTHING;

-- ─── Lookup: Fulfillment Methods ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS inventory_fulfillment_methods (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT        NOT NULL UNIQUE,
  sort_order  INT         NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO inventory_fulfillment_methods (name, sort_order) VALUES
  ('Make (In-House Production)',    1),
  ('Buy (Purchase from Supplier)',  2),
  ('Make or Buy',                   3),
  ('Subcontract',                   4)
ON CONFLICT (name) DO NOTHING;

-- ─── Lookup: Store Locations ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS inventory_store_locations (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT        NOT NULL UNIQUE,
  sort_order  INT         NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO inventory_store_locations (name, sort_order) VALUES
  ('Main Store',             1),
  ('Raw Material Store',     2),
  ('Finished Goods Store',   3),
  ('Work In Progress',       4),
  ('Scrap Yard',             5)
ON CONFLICT (name) DO NOTHING;

-- ─── Main: Inventory Items ────────────────────────────────────────────────────
-- Supports unlimited component hierarchy via parent_id self-reference.
-- level is always 1 for root items; each child = parent.level + 1.
CREATE TABLE IF NOT EXISTS inventory_items (
  id                    UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  item_code             TEXT          NOT NULL UNIQUE,
  item_name             TEXT          NOT NULL,
  item_type_id          UUID          REFERENCES inventory_item_types(id) ON DELETE SET NULL,
  category_id           UUID          REFERENCES inventory_categories(id) ON DELETE SET NULL,
  uom_id                UUID          REFERENCES inventory_uoms(id) ON DELETE SET NULL,
  -- Hierarchy
  parent_id             UUID          REFERENCES inventory_items(id) ON DELETE SET NULL,
  level                 INT           NOT NULL DEFAULT 1,
  -- Stock
  current_stock         NUMERIC(18,3) NOT NULL DEFAULT 0,
  reserved_stock        NUMERIC(18,3) NOT NULL DEFAULT 0,
  available_stock       NUMERIC(18,3) NOT NULL DEFAULT 0,
  -- Stock levels
  min_level             NUMERIC(18,3) NOT NULL DEFAULT 0,
  max_level             NUMERIC(18,3) NOT NULL DEFAULT 0,
  reorder_level         NUMERIC(18,3) NOT NULL DEFAULT 0,
  safety_stock          NUMERIC(18,3) NOT NULL DEFAULT 0,
  -- Procurement
  lead_time             INT,
  lead_time_unit        TEXT          NOT NULL DEFAULT 'days',
  fulfillment_method_id UUID          REFERENCES inventory_fulfillment_methods(id) ON DELETE SET NULL,
  -- Storage
  store_location_id     UUID          REFERENCES inventory_store_locations(id) ON DELETE SET NULL,
  rack_bin              TEXT,
  -- Quality
  heat_batch_no         TEXT,
  qc_status             TEXT          NOT NULL DEFAULT 'not_required',
  -- Meta
  status                TEXT          NOT NULL DEFAULT 'active',
  created_by            UUID,
  created_at            TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ─── Row Level Security ───────────────────────────────────────────────────────
ALTER TABLE inventory_item_types        ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_categories        ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_uoms              ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_fulfillment_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_store_locations   ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_items             ENABLE ROW LEVEL SECURITY;

-- Lookup tables: authenticated users can read and insert
CREATE POLICY "inv_item_types_read"   ON inventory_item_types        FOR SELECT TO authenticated USING (true);
CREATE POLICY "inv_item_types_insert" ON inventory_item_types        FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "inv_categories_read"   ON inventory_categories        FOR SELECT TO authenticated USING (true);
CREATE POLICY "inv_categories_insert" ON inventory_categories        FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "inv_uoms_read"         ON inventory_uoms              FOR SELECT TO authenticated USING (true);
CREATE POLICY "inv_uoms_insert"       ON inventory_uoms              FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "inv_fulfillment_read"   ON inventory_fulfillment_methods FOR SELECT TO authenticated USING (true);
CREATE POLICY "inv_fulfillment_insert" ON inventory_fulfillment_methods FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "inv_locations_read"    ON inventory_store_locations   FOR SELECT TO authenticated USING (true);
CREATE POLICY "inv_locations_insert"  ON inventory_store_locations   FOR INSERT TO authenticated WITH CHECK (true);

-- Items: authenticated users can read and insert
CREATE POLICY "inv_items_read"        ON inventory_items             FOR SELECT TO authenticated USING (true);
CREATE POLICY "inv_items_insert"      ON inventory_items             FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "inv_items_update"      ON inventory_items             FOR UPDATE TO authenticated USING (true);
