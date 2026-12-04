-- ============================================================================
-- 200_fix_grn_jo_destination_frozen_wo_route.sql
-- Fix: GRN destination previously looked for operations in the optional/legacy
--      work_order_operation_executions table (script 140). The current Job Order
--      flow instead persists and links to work_order_routing_operations.
--
-- Run AFTER scripts 184, 187 and 199 (and their prerequisites).
-- Safe and repeatable: function definition only; NO DML, NO stock posting,
-- NO reconstruction of execution rows, NO changes to JOs, GRNs, QC, or history.
-- Exact JO -> frozen WO operation link and active sending must resolve through
-- grn_jo_trace. Missing/ambiguous data remains blocked, never assumed final.
-- ============================================================================
BEGIN;

CREATE OR REPLACE FUNCTION public.grn_jo_destination(p_grn_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_grn          public.grn%ROWTYPE;
  v_trace        jsonb;
  v_jo           public.job_orders%ROWTYPE;
  v_route        public.work_order_routing_operations%ROWTYPE;
  v_seq_count    integer;
  v_next         public.work_order_routing_operations%ROWTYPE;
  v_next_used    boolean := false;
  v_reason       text;
BEGIN
  SELECT * INTO v_grn FROM public.grn WHERE id = p_grn_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('destination','UNKNOWN','next_process_used',false,
      'reason','The GRN could not be found.');
  END IF;
  IF v_grn.source_type IS DISTINCT FROM 'JO' THEN
    RETURN jsonb_build_object('destination','STORES','next_process_used',false,'reason',NULL);
  END IF;

  -- This existing function validates the frozen operation UUID, WO membership,
  -- source JO, the active sending and saved GRN lines (no matching by free text).
  v_trace := public.grn_jo_trace(p_grn_id);
  IF coalesce((v_trace->>'resolved')::boolean,false) IS NOT TRUE
     OR coalesce((v_trace->>'op_resolved')::boolean,false) IS NOT TRUE THEN
    v_reason := coalesce(NULLIF(v_trace->'reasons', '[]'::jsonb)::text,
                         'Job Order return is not fully linked to a saved Work Order operation.');
    RETURN jsonb_build_object('destination','UNKNOWN','next_process_used',false,
      'reason',v_reason);
  END IF;

  SELECT * INTO v_jo FROM public.job_orders WHERE id = v_grn.source_id;
  IF NOT FOUND OR v_jo.work_order_id IS NULL OR v_jo.work_order_operation_id IS NULL THEN
    RETURN jsonb_build_object('destination','UNKNOWN','next_process_used',false,
      'reason','The Job Order has no verified Work Order/operation link.');
  END IF;

  SELECT * INTO v_route
    FROM public.work_order_routing_operations o
   WHERE o.id = v_jo.work_order_operation_id
     AND o.work_order_id = v_jo.work_order_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('destination','UNKNOWN','next_process_used',false,
      'reason','The Job Order operation does not belong to the saved Work Order route.');
  END IF;

  -- Duplicate sequence positions make the route ambiguous; do not release stock.
  SELECT count(*) INTO v_seq_count
    FROM public.work_order_routing_operations o
   WHERE o.work_order_id = v_jo.work_order_id AND o.seq_no = v_route.seq_no;
  IF v_seq_count <> 1 THEN
    RETURN jsonb_build_object('destination','UNKNOWN','next_process_used',false,
      'reason','The saved Work Order route has ambiguous operation sequence numbers.');
  END IF;

  SELECT * INTO v_next
    FROM public.work_order_routing_operations o
   WHERE o.work_order_id = v_jo.work_order_id AND o.seq_no > v_route.seq_no
   ORDER BY o.seq_no, o.id LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('destination','STORES','next_process_used',false,'reason',NULL);
  END IF;

  -- For an intermediate operation, determine actual downstream use from
  -- recorded active next-operation sendings, NOT absent execution-status rows.
  v_next_used := coalesce(public.grn_jo_receipt_next_used_qty(p_grn_id),0) > 0;
  RETURN jsonb_build_object('destination','NEXT_PROCESS',
    'next_process_used',v_next_used,
    'reason','Intermediate process: cleared quantity follows the next process (' ||
             v_next.operation_code || '), not Stores.');
END;
$$;

COMMIT;

-- Read-only checks after deployment. No stock is posted by this script.
-- Expected for this test:
-- GRN-2026-00012 (Turning): NEXT_PROCESS
-- GRN-2026-00013 (Milling): STORES, provided exact links resolve.
SELECT g.grn_number,
       public.grn_jo_trace(g.id)->>'resolved' AS source_resolved,
       public.grn_jo_trace(g.id)->'reasons' AS source_reasons,
       public.grn_jo_destination(g.id)->>'destination' AS destination,
       public.grn_jo_destination(g.id)->>'reason' AS destination_reason
  FROM public.grn g
 WHERE g.grn_number IN ('GRN-2026-00012','GRN-2026-00013')
 ORDER BY g.grn_number;
