-- Job Order Section 2 — Linked Information
-- Safe to re-run. Does not modify or delete any existing row.

-- 1. Real link from a JO to the exact Work Order operation it was created for
ALTER TABLE public.job_orders
  ADD COLUMN IF NOT EXISTS work_order_operation_id uuid
  REFERENCES public.work_order_routing_operations(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_job_orders_work_order_operation
  ON public.job_orders (work_order_operation_id);

-- 2. Customer Order No. exactly as saved on the parent Work Order (reference text,
--    also used for Direct / Manual WOs, which have no formal customer-order link)
ALTER TABLE public.job_orders
  ADD COLUMN IF NOT EXISTS customer_order_no text;

-- 3. Source Type is inherited from the Work Order — no default such as 'Customer Shortage'.
--    Existing rows keep their current value.
ALTER TABLE public.job_orders
  ALTER COLUMN source_type DROP DEFAULT;

-- 4. Backfill the customer-order reference on existing JOs from their parent WO / order
UPDATE public.job_orders jo
SET customer_order_no = COALESCE(NULLIF(wo.customer_order_no, ''), o.order_number)
FROM public.job_orders j2
LEFT JOIN public.work_orders wo ON wo.id = j2.work_order_id
LEFT JOIN public.orders o ON o.id = COALESCE(j2.order_id, wo.order_id)
WHERE jo.id = j2.id
  AND jo.customer_order_no IS NULL;
