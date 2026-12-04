-- 154_grn_ready_qty_partial_qc.sql
-- Run manually in the Supabase SQL editor. Safe to re-run.
--
-- Ready for Stores must count QC-cleared quantity as soon as it is saved, even while the rest of
-- the line is still waiting for inspection. Until now grn_line_ready_qty() returned 0 for a QC
-- line whose inspection_status was still 'Pending' (partly inspected), so a first cleared
-- quantity (e.g. Accepted 4 of Received 10) could not be received into stock.
--
-- Only this one function changes. Same signature, same rules for no-QC lines and for lines whose
-- QC Required flag is not set. For QC Required = Yes the ready quantity is now:
--     Accepted Qty - Received into Stock Qty   (never below 0)
-- Accepted Qty is 0 before any result is saved, so an uninspected line still contributes nothing.
--
-- grn_line_stores_ready_qty(), grn_refresh_ready_flag(), grn_receive_into_stock() and the
-- triggers call this function and are NOT modified.

CREATE OR REPLACE FUNCTION public.grn_line_ready_qty(
  p_qc_required       boolean,
  p_inspection_status text,
  p_received          numeric,
  p_accepted          numeric,
  p_stock_received    numeric
) RETURNS numeric
LANGUAGE sql IMMUTABLE
AS $$
  SELECT GREATEST(
    0,
    CASE
      WHEN p_qc_required IS FALSE THEN coalesce(p_received, 0)
      WHEN p_qc_required IS TRUE  THEN coalesce(p_accepted, 0)
      ELSE 0
    END - coalesce(p_stock_received, 0)
  );
$$;

-- Re-evaluate the Ready for Stores flag on existing receipts that have partly inspected lines.
SELECT public.grn_refresh_ready_flag(g.id)
  FROM public.grn g
 WHERE g.status <> 'Draft'
   AND EXISTS (
     SELECT 1 FROM public.grn_line_items li
      WHERE li.grn_id = g.id
        AND li.qc_required IS TRUE
        AND coalesce(li.inspection_status, 'Pending') = 'Pending'
        AND coalesce(li.accepted_qty, 0) > 0
   );
