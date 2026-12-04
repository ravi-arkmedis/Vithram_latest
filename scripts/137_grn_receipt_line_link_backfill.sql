-- 137: OPTIONAL. Run only after 136, and only after reviewing the output of 135.
-- Fills grn_line_item_id on EXISTING GRN_RECEIPT rows, only where the GRN has exactly
-- one line with that item code (so the match is certain). Rows that are ambiguous are left NULL.
-- Does not change quantities, stock or any other column.

-- Preview: how many rows would be linked
SELECT count(*) AS rows_to_link
  FROM public.stores_transactions s
 WHERE s.transaction_type = 'GRN_RECEIPT'
   AND s.grn_line_item_id IS NULL
   AND (SELECT count(*) FROM public.grn_line_items l
         WHERE l.grn_id::text = s.source_id::text
           AND lower(btrim(l.item_code)) = lower(btrim(s.item_code))) = 1;

UPDATE public.stores_transactions s
   SET grn_line_item_id = (
         SELECT l.id FROM public.grn_line_items l
          WHERE l.grn_id::text = s.source_id::text
            AND lower(btrim(l.item_code)) = lower(btrim(s.item_code))
       )
 WHERE s.transaction_type = 'GRN_RECEIPT'
   AND s.grn_line_item_id IS NULL
   AND (SELECT count(*) FROM public.grn_line_items l
         WHERE l.grn_id::text = s.source_id::text
           AND lower(btrim(l.item_code)) = lower(btrim(s.item_code))) = 1;
