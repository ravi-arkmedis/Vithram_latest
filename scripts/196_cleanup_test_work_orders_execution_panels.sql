-- 196 cleanup: removes ONLY the two test Work Orders created by 196_seed_test_work_orders_execution_panels.sql
-- (Notes start with TEST-EXEC-PANELS-SEED) and everything linked to them. Run manually in the Supabase SQL editor.
-- Real Work Orders are never touched: every delete is limited to the ids of those two Work Orders.

DO $$
DECLARE
  v_wos  uuid[];
  v_jos  uuid[];
  v_grns uuid[];
BEGIN
  SELECT coalesce(array_agg(id), '{}') INTO v_wos FROM public.work_orders WHERE notes LIKE 'TEST-EXEC-PANELS-SEED%';
  IF array_length(v_wos, 1) IS NULL THEN
    RAISE NOTICE 'No test Work Orders found. Nothing to remove.';
    RETURN;
  END IF;

  SELECT coalesce(array_agg(id), '{}') INTO v_jos  FROM public.job_orders WHERE work_order_id = ANY (v_wos);
  SELECT coalesce(array_agg(id), '{}') INTO v_grns FROM public.grn        WHERE work_order_id = ANY (v_wos);

  IF to_regclass('public.job_order_return_sources') IS NOT NULL THEN
    DELETE FROM public.job_order_return_sources WHERE job_order_id = ANY (v_jos) OR source_job_order_id = ANY (v_jos);
  END IF;
  IF to_regclass('public.job_order_rework_sources') IS NOT NULL AND to_regclass('public.job_order_rework_sendings') IS NOT NULL THEN
    DELETE FROM public.job_order_rework_sources
     WHERE rework_sending_id IN (SELECT id FROM public.job_order_rework_sendings WHERE job_order_id = ANY (v_jos));
  END IF;
  IF to_regclass('public.job_order_rework_sendings') IS NOT NULL THEN
    DELETE FROM public.job_order_rework_sendings WHERE job_order_id = ANY (v_jos);
  END IF;
  IF to_regclass('public.job_order_send_entries') IS NOT NULL THEN
    DELETE FROM public.job_order_send_entries WHERE job_order_id = ANY (v_jos);
  END IF;
  IF to_regclass('public.wo_replacement_closures') IS NOT NULL THEN
    DELETE FROM public.wo_replacement_closures WHERE work_order_id = ANY (v_wos);
  END IF;
  IF to_regclass('public.work_order_history') IS NOT NULL THEN
    DELETE FROM public.work_order_history WHERE work_order_id = ANY (v_wos);
  END IF;

  DELETE FROM public.grn_line_items WHERE grn_id = ANY (v_grns);
  DELETE FROM public.grn            WHERE id = ANY (v_grns);
  DELETE FROM public.job_orders     WHERE id = ANY (v_jos);
  DELETE FROM public.work_orders    WHERE id = ANY (v_wos);   -- routing operations cascade

  RAISE NOTICE 'Removed % test Work Order(s), % Job Order(s), % GRN(s).', array_length(v_wos, 1), array_length(v_jos, 1), array_length(v_grns, 1);
END $$;
