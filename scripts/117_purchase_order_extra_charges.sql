-- ============================================================
-- 117_purchase_order_extra_charges.sql
-- Run manually in the Supabase SQL Editor (safe to re-run).
--
-- Adds purchase_orders.extra_charges: a list of supplier charges
-- (Freight, Packing, etc.) kept separate from the item rows.
--
-- Each element: { "id": uuid, "name": text, "amount": number,
--                 "gst_pct": number, "gst_amount": number, "total": number }
--
-- Nothing is dropped. The old freight / other_charges / currency /
-- exchange_rate columns stay in place; the PO screen simply stops using
-- Currency and Exchange Rate (all POs are INR).
-- ============================================================

ALTER TABLE public.purchase_orders
  ADD COLUMN IF NOT EXISTS extra_charges jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Carry existing fixed Freight / Other Charges amounts forward as 0% GST charge
-- rows so the Grand Total of existing POs does not change. Only touches rows
-- that have no extra charges yet, so re-running is harmless.
UPDATE public.purchase_orders po
   SET extra_charges =
         COALESCE((
           SELECT jsonb_agg(r.row_json)
             FROM (
               SELECT jsonb_build_object(
                        'id', gen_random_uuid(), 'name', 'Freight',
                        'amount', po.freight, 'gst_pct', 0,
                        'gst_amount', 0, 'total', po.freight) AS row_json
                WHERE COALESCE(po.freight, 0) > 0
               UNION ALL
               SELECT jsonb_build_object(
                        'id', gen_random_uuid(), 'name', 'Other Charges',
                        'amount', po.other_charges, 'gst_pct', 0,
                        'gst_amount', 0, 'total', po.other_charges)
                WHERE COALESCE(po.other_charges, 0) > 0
             ) r
         ), '[]'::jsonb)
 WHERE po.extra_charges = '[]'::jsonb
   AND (COALESCE(po.freight, 0) > 0 OR COALESCE(po.other_charges, 0) > 0);
