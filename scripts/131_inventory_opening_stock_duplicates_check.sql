-- Companion to 130_inventory_opening_stock_once_per_item.sql
-- Script 130 stopped because some items already have more than one opening_stock row.
-- The SELECT below only reads data. Run it first (alone) to see the affected rows.
-- Everything after it is commented out; nothing is changed unless you uncomment it.

-- STEP 1 (read-only): list every opening_stock row for the affected items.
-- rn = 1 is the earliest posting (the one to keep as the real Opening Stock).
SELECT
  t.item_id,
  i.item_name,
  i.item_code,
  ROW_NUMBER() OVER (PARTITION BY t.item_id ORDER BY t.created_at, t.id) AS rn,
  t.id AS transaction_id,
  t.transaction_date,
  t.quantity_change,
  t.previous_stock,
  t.resulting_stock,
  t.comment,
  t.import_reference,
  t.created_at
FROM inventory_stock_transactions t
LEFT JOIN inventory_items i ON i.id = t.item_id
WHERE t.transaction_type = 'opening_stock'
  AND t.item_id IN (
    SELECT item_id
    FROM inventory_stock_transactions
    WHERE transaction_type = 'opening_stock'
    GROUP BY item_id
    HAVING COUNT(*) > 1
  )
ORDER BY t.item_id, t.created_at, t.id;

-- STEP 2 (OPTIONAL, only after reviewing Step 1): keep the earliest opening_stock row
-- per item and reclassify the later ones as 'stock_correction'. This keeps every row,
-- quantity and the stock history; it does NOT touch inventory_items.current_stock.
-- Uncomment and run only if you agree that is the right treatment for your data.
--
-- WITH ranked AS (
--   SELECT id,
--          ROW_NUMBER() OVER (PARTITION BY item_id ORDER BY created_at, id) AS rn
--   FROM inventory_stock_transactions
--   WHERE transaction_type = 'opening_stock'
-- )
-- UPDATE inventory_stock_transactions t
-- SET transaction_type = 'stock_correction',
--     reason = COALESCE(t.reason, 'Duplicate opening stock reclassified')
-- FROM ranked r
-- WHERE t.id = r.id
--   AND r.rn > 1;

-- STEP 3: re-run scripts/130_inventory_opening_stock_once_per_item.sql
