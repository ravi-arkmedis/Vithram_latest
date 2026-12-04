-- Print JO (vendor PDF): keep the vendor address used for a sent Job Order.
--
-- A sent JO must reprint with the vendor address it was issued with, even if the Vendor Master address is
-- changed later. Contact Person / Contact No. / Email, Vendor Name and the instruction fields are already
-- stored on job_orders; only the address had no saved copy.
--
--   1. job_orders.vendor_address   text, written once by the app when a JO is successfully released and sent.
--   2. One-time best-effort backfill for JOs that were ALREADY sent before this script: their address is taken from
--      the vendor's current default active address (else the Vendor Master address). It is the best value
--      available for those older JOs; JOs sent after this script keep their own issued address.
--
-- Safe to run more than once. Nothing else is changed: no stock, status, quantity, Sent Date or posting data is touched.

ALTER TABLE public.job_orders
  ADD COLUMN IF NOT EXISTS vendor_address text;

DO $$
BEGIN
  IF to_regclass('public.supplier_vendor_addresses') IS NOT NULL THEN
    UPDATE public.job_orders j
       SET vendor_address = (
         SELECT concat_ws(E'\n',
                  nullif(concat_ws(', ', nullif(btrim(a.address_line1), ''), nullif(btrim(a.address_line2), '')), ''),
                  nullif(concat_ws(', ', nullif(btrim(a.city), ''), nullif(btrim(a.state), ''),
                                         nullif(btrim(a.pincode), '')), ''))
           FROM public.supplier_vendor_addresses a
          WHERE a.supplier_id = j.vendor_id
            AND a.status = 'active'
          ORDER BY a.is_default DESC, a.created_at ASC
          LIMIT 1
       )
     WHERE j.vendor_address IS NULL
       AND j.vendor_id IS NOT NULL
       AND j.sent_date IS NOT NULL;
  END IF;

  UPDATE public.job_orders j
     SET vendor_address = nullif(btrim(m.address), '')
    FROM public.supplier_vendor_master m
   WHERE m.id = j.vendor_id
     AND j.vendor_address IS NULL
     AND j.sent_date IS NOT NULL;
END $$;

NOTIFY pgrst, 'reload schema';
