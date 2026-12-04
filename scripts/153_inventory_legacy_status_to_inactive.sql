-- Treat existing Discontinued / Obsolete Inventory Items as Inactive.
-- Only the status value changes. Item identity (id, item_code), stock, BOMs, transactions and
-- history are untouched. No status-history / audit rows are created because these are dummy
-- records and no reason exists for them.

UPDATE public.inventory_items
   SET status = 'inactive'
 WHERE lower(btrim(status)) IN ('discontinued', 'obsolete');

-- Check (expect zero rows):
-- SELECT id, item_code, status FROM public.inventory_items
--  WHERE lower(btrim(status)) IN ('discontinued', 'obsolete');
