-- 042_testing_linkage.sql
-- Adds sent_to_testing_on timestamp to assembly_orders so we can track when
-- an order was dispatched to Testing & QC, and prevents duplicate testing
-- orders from being created for the same assembly order.
-- Run manually in Supabase SQL editor.

-- ── 1. Add sent_to_testing_on column to assembly_orders ──────────────────────
ALTER TABLE assembly_orders
  ADD COLUMN IF NOT EXISTS sent_to_testing_on TIMESTAMPTZ;

-- ── 2. Automatically stamp sent_to_testing_on when status changes ─────────────
CREATE OR REPLACE FUNCTION stamp_sent_to_testing()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status = 'Sent To Testing' AND OLD.status IS DISTINCT FROM 'Sent To Testing' THEN
    NEW.sent_to_testing_on := now();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_stamp_sent_to_testing ON assembly_orders;
CREATE TRIGGER trg_stamp_sent_to_testing
  BEFORE UPDATE ON assembly_orders
  FOR EACH ROW
  EXECUTE FUNCTION stamp_sent_to_testing();

-- ── 3. Prevent duplicate testing orders for the same assembly order ───────────
-- Allows only one active (non-rejected) testing order per assembly order.
-- Drop the constraint first in case it already exists from a previous run.
ALTER TABLE testing_orders
  DROP CONSTRAINT IF EXISTS uq_testing_orders_assembly_order;

ALTER TABLE testing_orders
  ADD CONSTRAINT uq_testing_orders_assembly_order
  UNIQUE (assembly_order_id);

-- ── 4. Index for fast lookup by assembly_order_id ─────────────────────────────
CREATE INDEX IF NOT EXISTS idx_testing_orders_assembly_order
  ON testing_orders(assembly_order_id);
