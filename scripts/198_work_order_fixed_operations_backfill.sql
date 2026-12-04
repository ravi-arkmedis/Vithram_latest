-- =============================================================
-- 198_work_order_fixed_operations_backfill.sql
-- Run manually in the Supabase SQL Editor.
--
-- Released Work Orders keep their frozen operations in work_orders.operations (JSON), but the
-- Work Order Operations screen and Job Order selection read the fixed operation records in
-- work_order_routing_operations. Older releases (for example UAT-RCC-N-20261104) never got those
-- records. This script creates them FROM THE WORK ORDER'S OWN SAVED SNAPSHOT only:
--   * it does not read Component Routing Master;
--   * it does not touch Work Orders that already have fixed operation records;
--   * it does not change the Work Order itself;
--   * it skips Draft Work Orders (their route is not fixed yet).
-- Run the preview SELECT first, then the INSERT.
-- =============================================================

-- 1) Preview: released Work Orders that have a saved snapshot but no fixed operation records.
SELECT w.wo_number, w.status, jsonb_array_length(w.operations::jsonb) AS snapshot_operations
  FROM public.work_orders w
 WHERE lower(btrim(coalesce(w.status, ''))) <> 'draft'
   AND w.operations IS NOT NULL
   AND jsonb_typeof(w.operations::jsonb) = 'array'
   AND jsonb_array_length(w.operations::jsonb) > 0
   AND NOT EXISTS (SELECT 1 FROM public.work_order_routing_operations r WHERE r.work_order_id = w.id)
 ORDER BY w.wo_number;

-- 2) Create the missing fixed operation records from each Work Order's own snapshot.
INSERT INTO public.work_order_routing_operations (
  work_order_id, seq_no, operation_code, operation_name,
  work_center_code, work_center_id,
  std_time_min, setup_time_min, move_time_min,
  qc_required, outsource_allowed
)
SELECT
  w.id,
  coalesce(NULLIF(op.value->>'seq', '')::integer, op.ord::integer * 10),
  coalesce(NULLIF(btrim(op.value->>'op_code'), ''), 'OP-' || op.ord),
  coalesce(NULLIF(btrim(op.value->>'op_name'), ''), 'Operation ' || op.ord),
  NULLIF(btrim(op.value->>'wc_code'), ''),
  (SELECT c.id FROM public.work_centers c WHERE c.id::text = NULLIF(btrim(op.value->>'wc_id'), '')),
  coalesce(NULLIF(op.value->>'std_time', '')::numeric, 0),
  coalesce(NULLIF(op.value->>'setup_time', '')::numeric, 0),
  coalesce(NULLIF(op.value->>'move_time', '')::numeric, 0),
  coalesce((op.value->>'inspection')::boolean, false),
  coalesce((op.value->>'outsource')::boolean, false)
  FROM public.work_orders w
 CROSS JOIN LATERAL jsonb_array_elements(w.operations::jsonb) WITH ORDINALITY AS op(value, ord)
 WHERE lower(btrim(coalesce(w.status, ''))) <> 'draft'
   AND w.operations IS NOT NULL
   AND jsonb_typeof(w.operations::jsonb) = 'array'
   AND NOT EXISTS (SELECT 1 FROM public.work_order_routing_operations r WHERE r.work_order_id = w.id);
