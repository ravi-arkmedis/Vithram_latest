-- Opening Stock may be posted only once per Item (a zero-quantity opening counts).
-- The API already blocks repeats; this index is a database-level safety net
-- against two simultaneous postings.
--
-- This script is self-checking and safe to run as-is (no edits needed):
--   1. It looks up the real column names of inventory_stock_transactions.
--   2. If the item column is missing, it stops and tells you what columns exist.
--   3. If an item already has more than one opening_stock row, it stops and
--      tells you how many items are affected. Nothing is modified or deleted.
--   4. Otherwise it creates the unique index (and does nothing if it exists).
--
-- OPTIONAL diagnostic (run separately if the script below raises an error):
--   SELECT column_name, data_type
--   FROM information_schema.columns
--   WHERE table_name = 'inventory_stock_transactions'
--   ORDER BY ordinal_position;

DO $$
DECLARE
  item_col   text;
  dup_items  integer;
BEGIN
  IF to_regclass('public.inventory_stock_transactions') IS NULL THEN
    RAISE EXCEPTION 'Table inventory_stock_transactions does not exist. Run scripts/100_inventory_stock_transactions.sql first.';
  END IF;

  SELECT column_name INTO item_col
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'inventory_stock_transactions'
    AND column_name IN ('item_id', 'inventory_item_id')
  ORDER BY CASE column_name WHEN 'item_id' THEN 1 ELSE 2 END
  LIMIT 1;

  IF item_col IS NULL THEN
    RAISE EXCEPTION 'No item_id / inventory_item_id column found on inventory_stock_transactions. Existing columns: %',
      (SELECT string_agg(column_name, ', ' ORDER BY ordinal_position)
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'inventory_stock_transactions');
  END IF;

  EXECUTE format(
    'SELECT COUNT(*) FROM (
       SELECT %1$I FROM public.inventory_stock_transactions
       WHERE transaction_type = ''opening_stock''
       GROUP BY %1$I HAVING COUNT(*) > 1
     ) d', item_col)
  INTO dup_items;

  IF dup_items > 0 THEN
    RAISE EXCEPTION '% item(s) already have more than one opening_stock row. Resolve them before creating the unique index.', dup_items;
  END IF;

  EXECUTE format(
    'CREATE UNIQUE INDEX IF NOT EXISTS uq_inv_stock_txn_one_opening_per_item
       ON public.inventory_stock_transactions (%I)
       WHERE transaction_type = ''opening_stock''', item_col);

  RAISE NOTICE 'Unique opening-stock index is in place on column %.', item_col;
END
$$;
