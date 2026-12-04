-- 146_oc_number_mode.sql
-- OC Number creation mode (Automatic / Manual).
-- Run manually. Safe to re-run; adds one nullable-safe column only.
--
-- Automatic OCs keep working even before this script is run (the column is
-- only written when the user chooses Manual numbering). Run it before using
-- Manual mode.

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS oc_number_mode TEXT NOT NULL DEFAULT 'automatic';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_oc_number_mode_check'
  ) THEN
    ALTER TABLE orders
      ADD CONSTRAINT orders_oc_number_mode_check
      CHECK (oc_number_mode IN ('automatic', 'manual'));
  END IF;
END $$;

-- OPTIONAL (not run by the app): case-insensitive uniqueness at database level.
-- The API already blocks case-insensitive duplicates. Only create this index if
-- the query below returns no rows, otherwise creation will fail.
--
--   SELECT lower(btrim(order_number)) AS n, count(*)
--   FROM orders GROUP BY 1 HAVING count(*) > 1;
--
--   CREATE UNIQUE INDEX IF NOT EXISTS orders_order_number_ci_uniq
--     ON orders (lower(btrim(order_number)));
