-- Job Order Section 3 — Component Information (Drawing / Revision rows)
-- Safe to re-run. Does not modify or delete any existing Job Order row.
-- Run AFTER 175_job_order_section1.sql and 176_job_order_section2.sql.

-- 1. JO-specific Drawing No. / Revision No. rows.
--    Each row belongs to one Job Order and is saved against that JO's component and
--    selected Work Order operation. Rows are references to physical drawings for the vendor;
--    nothing here links to a Drawing Master, Inventory or the Work Order.
CREATE TABLE IF NOT EXISTS public.job_order_drawings (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_order_id            uuid NOT NULL REFERENCES public.job_orders(id) ON DELETE CASCADE,
  work_order_id           uuid REFERENCES public.work_orders(id) ON DELETE SET NULL,
  inventory_item_id       uuid REFERENCES public.inventory_items(id) ON DELETE SET NULL,
  work_order_operation_id uuid REFERENCES public.work_order_routing_operations(id) ON DELETE SET NULL,
  operation_code          text,
  drawing_no              text,
  revision_no             text,
  sort_order              integer NOT NULL DEFAULT 0,
  created_at              timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_job_order_drawings_jo
  ON public.job_order_drawings (job_order_id, sort_order);

-- 2. RLS (same pattern as the other Job Order tables)
ALTER TABLE public.job_order_drawings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "auth_read_jod" ON public.job_order_drawings;
CREATE POLICY "auth_read_jod" ON public.job_order_drawings
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "auth_insert_jod" ON public.job_order_drawings;
CREATE POLICY "auth_insert_jod" ON public.job_order_drawings
  FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "auth_update_jod" ON public.job_order_drawings;
CREATE POLICY "auth_update_jod" ON public.job_order_drawings
  FOR UPDATE TO authenticated USING (true);

DROP POLICY IF EXISTS "auth_delete_jod" ON public.job_order_drawings;
CREATE POLICY "auth_delete_jod" ON public.job_order_drawings
  FOR DELETE TO authenticated USING (true);

-- 3. Carry existing single Drawing No. / Revision No. pairs forward as one row each, so
--    already-saved Job Orders keep their reference. Only JOs without any drawing row are touched,
--    and the legacy job_orders.drawing_no / revision_no columns are left exactly as they are.
INSERT INTO public.job_order_drawings
  (job_order_id, work_order_id, inventory_item_id, work_order_operation_id, operation_code,
   drawing_no, revision_no, sort_order)
SELECT jo.id, jo.work_order_id, jo.inventory_item_id, jo.work_order_operation_id, jo.operation_code,
       NULLIF(btrim(jo.drawing_no), ''), NULLIF(btrim(jo.revision_no), ''), 0
FROM public.job_orders jo
WHERE (NULLIF(btrim(jo.drawing_no), '') IS NOT NULL OR NULLIF(btrim(jo.revision_no), '') IS NOT NULL)
  AND NOT EXISTS (SELECT 1 FROM public.job_order_drawings d WHERE d.job_order_id = jo.id);

-- 4. Completed Qty / Balance Qty columns on job_orders are intentionally NOT touched.
--    They are removed only from the Create JO Component Information section in the app;
--    existing progress data stays in place.
