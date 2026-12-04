-- Run AFTER reviewing the output of scripts/131_inventory_opening_stock_duplicates_check.sql.
-- For every item with more than one 'opening_stock' row, keep the earliest posting
-- (by created_at, then id) as the real Opening Stock and reclassify the later ones as
-- 'stock_correction'. No rows are deleted, quantities / previous_stock / resulting_stock
-- are untouched, and inventory_items.current_stock is NOT modified.
-- After this, re-run scripts/130_inventory_opening_stock_once_per_item.sql.

BEGIN;

WITH ranked AS (
  SELECT id,
         ROW_NUMBER() OVER (PARTITION BY item_id ORDER BY created_at, id) AS rn
  FROM inventory_stock_transactions
  WHERE transaction_type = 'opening_stock'
)
UPDATE inventory_stock_transactions t
SET transaction_type = 'stock_correction',
    reason = COALESCE(t.reason, 'Duplicate opening stock reclassified')
FROM ranked r
WHERE t.id = r.id
  AND r.rn > 1;

-- Verification: must return 0 rows before you COMMIT.
SELECT item_id, COUNT(*) AS opening_rows
FROM inventory_stock_transactions
WHERE transaction_type = 'opening_stock'
GROUP BY item_id
HAVING COUNT(*) > 1;

COMMIT;
