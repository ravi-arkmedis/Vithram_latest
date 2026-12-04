-- 135: READ-ONLY diagnosis. Changes nothing.
-- Why: Receive into Stock saves its movement in stores_transactions (type GRN_RECEIPT),
-- while Stock History used to read only inventory_stock_transactions.
-- Replace the item code below if you want to check another item.

-- 1) Item: current stock vs. everything saved against it
WITH it AS (
  SELECT id, item_code, item_name, coalesce(current_stock, 0) AS current_stock
    FROM public.inventory_items
   WHERE lower(btrim(item_code)) = lower(btrim('UAT-INV-20261001-01'))
)
SELECT it.item_code,
       it.current_stock,
       (SELECT coalesce(sum(quantity_change), 0) FROM public.inventory_stock_transactions x WHERE x.item_id = it.id) AS inventory_ledger_total,
       (SELECT coalesce(sum(qty_change), 0)      FROM public.stores_transactions s
         WHERE s.inventory_item_id = it.id AND s.transaction_type = 'GRN_RECEIPT')                                  AS grn_receipt_total,
       (SELECT coalesce(sum(qty_change), 0)      FROM public.stores_transactions s
         WHERE s.inventory_item_id = it.id AND s.transaction_type = 'GRN_ACCEPTED')                                AS legacy_grn_accepted_total
  FROM it;

-- 2) Every GRN movement saved for that item (what Stock History should now show)
SELECT s.id, s.transaction_type, s.transaction_date, s.qty_change, s.stock_before, s.stock_after,
       s.store_location, s.source_id AS grn_id, s.source_reference_no, s.created_by, s.created_at
  FROM public.stores_transactions s
  JOIN public.inventory_items i ON i.id = s.inventory_item_id
 WHERE lower(btrim(i.item_code)) = lower(btrim('UAT-INV-20261001-01'))
   AND s.source_type = 'GRN'
 ORDER BY s.transaction_date, s.created_at;

-- 3) GRN lines for that item: Stock Received Qty should equal the receipts saved per GRN
SELECT g.grn_number, l.id AS grn_line_id, l.item_code, l.stock_received_qty,
       (SELECT coalesce(sum(s.qty_change), 0) FROM public.stores_transactions s
         WHERE s.source_type = 'GRN' AND s.transaction_type = 'GRN_RECEIPT'
           AND s.source_id::text = g.id::text AND lower(btrim(s.item_code)) = lower(btrim(l.item_code))) AS receipts_saved_for_grn_item
  FROM public.grn_line_items l
  JOIN public.grn g ON g.id = l.grn_id
 WHERE lower(btrim(l.item_code)) = lower(btrim('UAT-INV-20261001-01'))
 ORDER BY g.grn_number;

-- 4) Receipts that cannot be tied to an inventory item (would never appear in any item's history)
SELECT id, item_code, qty_change, source_reference_no, created_at
  FROM public.stores_transactions
 WHERE transaction_type = 'GRN_RECEIPT' AND inventory_item_id IS NULL;
