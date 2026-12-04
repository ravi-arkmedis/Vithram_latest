-- =============================================================================
-- Inventory Master Simplification Migration
-- Run this in your Supabase SQL Editor (or psql) once before using the
-- updated Create/Edit Item form.
--
-- This migration is purely additive/renaming — it does NOT drop any existing
-- column, so old data (parent_id, level, current_stock, heat_batch_no,
-- qc_status, etc.) remains intact and is still readable by other screens
-- (e.g. the Inventory Master list, item detail view, BOM explosion).
-- =============================================================================

-- ─── New fields used by the simplified Create/Edit Item form ────────────────

ALTER TABLE inventory_items
  ADD COLUMN IF NOT EXISTS moc_material_grade TEXT;

-- Nullable on purpose: the user must explicitly choose Yes/No, so we never
-- want a default value auto-selected.
ALTER TABLE inventory_items
  ADD COLUMN IF NOT EXISTS qc_required BOOLEAN;

-- ─── Item Type: add "Common Item" ────────────────────────────────────────────

INSERT INTO inventory_item_types (name, sort_order) VALUES
  ('Common Item', 7)
ON CONFLICT (name) DO NOTHING;

-- ─── Preferred Fulfillment Method: relabel to the 3 required values ─────────
-- We rename the two equivalent existing rows in place (so any item already
-- linked to them keeps a valid, correctly-labelled reference) and add the
-- one new row. "Make or Buy" and "Subcontract" are intentionally left in the
-- table (not deleted, to avoid breaking any existing foreign-key references)
-- but the app's Create/Edit Item form now only shows the 3 values below.

UPDATE inventory_fulfillment_methods
  SET name = 'Purchase', sort_order = 1
  WHERE name = 'Buy (Purchase from Supplier)';

UPDATE inventory_fulfillment_methods
  SET name = 'Production — In-House', sort_order = 2
  WHERE name = 'Make (In-House Production)';

INSERT INTO inventory_fulfillment_methods (name, sort_order) VALUES
  ('Production — Outsourced', 3)
ON CONFLICT (name) DO NOTHING;
