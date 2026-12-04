-- =============================================================================
-- Inventory Stock Reference Migration
-- Run this in your Supabase SQL Editor (or psql) once before using the
-- Enter Opening Stock / Import Opening Stock / Correct Stock / View Stock
-- History features on the Inventory Master page.
--
-- Purely additive — does not touch any existing table, column, or row.
-- =============================================================================

-- ─── Stock ledger: every opening-stock entry and every stock correction ─────
-- current_stock on inventory_items stays the read-only, always-up-to-date
-- result of this ledger. Nothing writes to current_stock directly except the
-- API routes that also insert a row here.
CREATE TABLE IF NOT EXISTS inventory_stock_transactions (
  id                 UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id            UUID          NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
  transaction_type   TEXT          NOT NULL CHECK (transaction_type IN ('opening_stock', 'stock_correction')),
  transaction_date   DATE          NOT NULL,
  store_location_id  UUID          REFERENCES inventory_store_locations(id) ON DELETE SET NULL,
  -- Signed change applied to current_stock (positive = added, negative = reduced)
  quantity_change    NUMERIC(18,3) NOT NULL,
  previous_stock     NUMERIC(18,3) NOT NULL DEFAULT 0,
  resulting_stock     NUMERIC(18,3) NOT NULL DEFAULT 0,
  comment            TEXT,
  reason             TEXT,
  -- Set to a shared batch id for every row created by the same Excel import
  import_reference   TEXT,
  created_by         UUID,
  created_at         TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inv_stock_txn_item_id ON inventory_stock_transactions(item_id);
CREATE INDEX IF NOT EXISTS idx_inv_stock_txn_date    ON inventory_stock_transactions(transaction_date);

ALTER TABLE inventory_stock_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "inv_stock_txn_read"   ON inventory_stock_transactions FOR SELECT TO authenticated USING (true);
CREATE POLICY "inv_stock_txn_insert" ON inventory_stock_transactions FOR INSERT TO authenticated WITH CHECK (true);
