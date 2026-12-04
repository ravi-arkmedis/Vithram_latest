-- ============================================================
-- 134_grn_stock_posting_check.sql
-- READ ONLY. Run each query in the Supabase SQL Editor. Nothing is changed.
--
-- Purpose: confirm that "Received into Stock Qty" on every GRN Item line agrees with the saved
-- Receive into Stock transactions, and that no line was posted above what it was eligible for.
-- If any rows come back, report them first - do NOT edit saved transactions until reviewed.
-- ============================================================

-- 1. Line counter vs saved stock transactions (GRN_RECEIPT) for the same GRN and Item.
--    Expect 0 rows.
SELECT g.grn_number,
       li.item_code,
       li.stock_received_qty                  AS line_stock_received_qty,
       coalesce(t.posted, 0)                  AS posted_in_transactions
  FROM public.grn_line_items li
  JOIN public.grn g ON g.id = li.grn_id
  LEFT JOIN (
    SELECT st.source_id::text AS grn_id, lower(btrim(st.item_code)) AS k, sum(st.qty_change) AS posted
      FROM public.stores_transactions st
     WHERE st.source_type = 'GRN' AND st.transaction_type = 'GRN_RECEIPT'
     GROUP BY 1, 2
  ) t ON t.grn_id = li.grn_id::text AND t.k = lower(btrim(li.item_code))
 WHERE round(coalesce(li.stock_received_qty, 0), 3) <> round(coalesce(t.posted, 0), 3)
 ORDER BY g.grn_number, li.item_code;

-- 2. Lines posted above their eligible quantity (Received Qty if no QC, Accepted Qty if QC).
--    Expect 0 rows.
SELECT g.grn_number,
       li.item_code,
       li.qc_required,
       li.received_qty,
       li.accepted_qty,
       li.stock_received_qty
  FROM public.grn_line_items li
  JOIN public.grn g ON g.id = li.grn_id
 WHERE coalesce(li.stock_received_qty, 0) >
       CASE WHEN li.qc_required IS TRUE THEN coalesce(li.accepted_qty, 0) ELSE coalesce(li.received_qty, 0) END
 ORDER BY g.grn_number, li.item_code;

-- 3. Stock transactions for a GRN whose Item is not on any line of that GRN. Expect 0 rows.
SELECT st.id, st.source_reference_no, st.item_code, st.qty_change
  FROM public.stores_transactions st
 WHERE st.source_type = 'GRN'
   AND st.transaction_type = 'GRN_RECEIPT'
   AND NOT EXISTS (
     SELECT 1 FROM public.grn_line_items li
      WHERE li.grn_id::text = st.source_id::text
        AND lower(btrim(li.item_code)) = lower(btrim(st.item_code))
   );
