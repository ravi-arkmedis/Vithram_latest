-- 196: TEST DATA ONLY. Creates two clearly marked test Work Orders so every Work Order Operations panel can be checked.
-- Run manually in the Supabase SQL editor. Run AFTER scripts 182, 184, 188, 190, 191 and 193.
-- Adds rows only: no existing table, column, function or row is altered. Remove with 196_cleanup_test_work_orders_execution_panels.sql.
-- Refuses to run twice (both Work Orders are marked in Notes with TEST-EXEC-PANELS-SEED).
--
-- WO A  "Panels demo"        Qty 100, 2 operations (Machining -> Plating). Shows every panel with data.
--   Qty Ordered 100 | Qty Completed 8 | Qty In Process 76 | Qty Pending 16
--   In Process 76 = At Vendor 28 + Pending QC 20 + Rework Pending 4 + Ready for Next Process 24
--   At Vendor 28 = 20 original (Op 10) + 4 rework (/RW1) + 4 original (Op 20)
--   Pending 16 = Not Yet Started 10 + Replacement Required 6
--   Close Without Replacement is correctly REFUSED here (pieces still in process).
--
-- WO B  "Close without replacement"  Qty 50, 1 operation. Qty Completed 44, In Process 0, Pending 6 (all Replacement Required).
--   Close Without Replacement is available and succeeds here.

DO $$
DECLARE
  v_marker   constant text := 'TEST-EXEC-PANELS-SEED';
  v_uom      constant text := 'Nos';
  v_wo_a     uuid;  v_wo_b   uuid;
  v_op10     uuid;  v_op20   uuid;  v_opb     uuid;
  v_jo_a     uuid;  v_jo_b   uuid;  v_jo_c    uuid;
  v_jo_a_no  text;
  v_grn_a1   uuid;  v_grn_a2 uuid;  v_grn_b1  uuid;  v_grn_c1 uuid;
  v_grn_a1_no text;
  v_line_a1  uuid;
  v_today    date := current_date;
  v_now      timestamptz := now();
BEGIN
  IF EXISTS (SELECT 1 FROM public.work_orders WHERE notes LIKE v_marker || '%') THEN
    RAISE EXCEPTION 'Test Work Orders already exist. Run the 196 cleanup script first if you want to recreate them.';
  END IF;

  -- ===== WO A =====
  INSERT INTO public.work_orders
    (status, priority, source_type, customer_name, component_code, component_name, uom,
     required_qty, work_order_qty, completed_qty, total_operations, notes)
  VALUES
    ('In Process', 'Medium', 'Internal', 'TEST CUSTOMER', 'TEST-COMP-A', 'TEST Shaft (panels demo)', v_uom,
     100, 100, 0, 2, v_marker || '-A')
  RETURNING id INTO v_wo_a;

  INSERT INTO public.work_order_routing_operations (work_order_id, seq_no, operation_code, operation_name, qc_required, outsource_allowed)
  VALUES (v_wo_a, 10, 'TEST-MACH', 'Machining', true, true) RETURNING id INTO v_op10;
  INSERT INTO public.work_order_routing_operations (work_order_id, seq_no, operation_code, operation_name, qc_required, outsource_allowed)
  VALUES (v_wo_a, 20, 'TEST-PLAT', 'Plating', true, true) RETURNING id INTO v_op20;

  -- Op 10 JO: 90 of 100 sent (10 never started)
  INSERT INTO public.job_orders
    (status, work_order_id, work_order_operation_id, component_code, component_name, uom, job_order_qty,
     operation_code, operation_name, vendor_code, vendor_name, sent_date, sent_at, released_at, special_instructions)
  VALUES
    ('Released', v_wo_a, v_op10, 'TEST-COMP-A', 'TEST Shaft (panels demo)', v_uom, 90,
     'TEST-MACH', 'Machining', 'TEST-V1', 'TEST Vendor Machining', v_today - 10, v_now - interval '10 days', v_now - interval '10 days', v_marker)
  RETURNING id, jo_number INTO v_jo_a, v_jo_a_no;
  INSERT INTO public.job_order_send_entries (job_order_id, work_order_id, work_order_operation_id, qty, uom, status, sent_at)
  VALUES (v_jo_a, v_wo_a, v_op10, 90, v_uom, 'Active', v_now - interval '10 days');

  -- Op 20 (final) JO: 12 sent, made from accepted Op 10 returns
  INSERT INTO public.job_orders
    (status, work_order_id, work_order_operation_id, component_code, component_name, uom, job_order_qty,
     operation_code, operation_name, vendor_code, vendor_name, sent_date, sent_at, released_at, special_instructions)
  VALUES
    ('Released', v_wo_a, v_op20, 'TEST-COMP-A', 'TEST Shaft (panels demo)', v_uom, 12,
     'TEST-PLAT', 'Plating', 'TEST-V2', 'TEST Vendor Plating', v_today - 4, v_now - interval '4 days', v_now - interval '4 days', v_marker)
  RETURNING id INTO v_jo_b;
  INSERT INTO public.job_order_send_entries (job_order_id, work_order_id, work_order_operation_id, qty, uom, status, sent_at)
  VALUES (v_jo_b, v_wo_a, v_op20, 12, v_uom, 'Active', v_now - interval '4 days');

  -- Op 10 return 1: received 60 = accepted 30 + rejected 10 (rework 4 unsent + non-reusable 6) + pending QC 20
  INSERT INTO public.grn
    (status, source_type, source_id, source_reference_no, work_order_id, component_code, component_name, uom,
     po_jo_qty, received_qty, accepted_qty, rejected_qty, supplier_name, remarks)
  VALUES
    ('Inspected', 'JO', v_jo_a, v_jo_a_no, v_wo_a, 'TEST-COMP-A', 'TEST Shaft (panels demo)', v_uom,
     90, 60, 30, 10, 'TEST Vendor Machining', v_marker)
  RETURNING id, grn_number INTO v_grn_a1, v_grn_a1_no;
  INSERT INTO public.grn_line_items
    (grn_id, item_code, item_name, uom, ordered_qty, received_qty, accepted_qty, rejected_qty,
     rework_qty, non_reusable_qty, rework_sent_qty, inspection_status, qc_required, stock_received_qty)
  VALUES
    (v_grn_a1, 'TEST-COMP-A', 'TEST Shaft (panels demo)', v_uom, 90, 60, 30, 10,
     4, 6, 0, 'Rework', true, 0)
  RETURNING id INTO v_line_a1;

  -- Op 10 return 2: received 10 = accepted 6 + rejected 4, all 4 sent back for rework (still at vendor)
  INSERT INTO public.grn
    (status, source_type, source_id, source_reference_no, work_order_id, component_code, component_name, uom,
     po_jo_qty, received_qty, accepted_qty, rejected_qty, supplier_name, remarks)
  VALUES
    ('Inspected', 'JO', v_jo_a, v_jo_a_no, v_wo_a, 'TEST-COMP-A', 'TEST Shaft (panels demo)', v_uom,
     90, 10, 6, 4, 'TEST Vendor Machining', v_marker)
  RETURNING id INTO v_grn_a2;
  INSERT INTO public.grn_line_items
    (grn_id, item_code, item_name, uom, ordered_qty, received_qty, accepted_qty, rejected_qty,
     rework_qty, non_reusable_qty, rework_sent_qty, inspection_status, qc_required, stock_received_qty)
  VALUES
    (v_grn_a2, 'TEST-COMP-A', 'TEST Shaft (panels demo)', v_uom, 90, 10, 6, 4,
     4, 0, 4, 'Rework', true, 0);
  INSERT INTO public.job_order_rework_sendings
    (job_order_id, work_order_id, work_order_operation_id, component_code, uom, rework_seq, rework_reference, sent_date, sent_qty, status)
  VALUES
    (v_jo_a, v_wo_a, v_op10, 'TEST-COMP-A', v_uom, 1, v_jo_a_no || '/RW1', v_today - 2, 4, 'Active');

  -- The 12 pieces used by the Op 20 JO come from Op 10 return 1
  INSERT INTO public.job_order_return_sources
    (job_order_id, source_job_order_id, source_grn_id, source_grn_line_item_id, source_grn_number, qty, uom)
  VALUES
    (v_jo_b, v_jo_a, v_grn_a1, v_line_a1, v_grn_a1_no, 12, v_uom);

  -- Op 20 (final) return: received 8, all accepted = Qty Completed 8 (4 still at vendor)
  INSERT INTO public.grn
    (status, source_type, source_id, source_reference_no, work_order_id, component_code, component_name, uom,
     po_jo_qty, received_qty, accepted_qty, rejected_qty, supplier_name, remarks)
  VALUES
    ('Accepted', 'JO', v_jo_b, (SELECT jo_number FROM public.job_orders WHERE id = v_jo_b), v_wo_a, 'TEST-COMP-A', 'TEST Shaft (panels demo)', v_uom,
     12, 8, 8, 0, 'TEST Vendor Plating', v_marker)
  RETURNING id INTO v_grn_b1;
  INSERT INTO public.grn_line_items
    (grn_id, item_code, item_name, uom, ordered_qty, received_qty, accepted_qty, rejected_qty,
     rework_qty, non_reusable_qty, rework_sent_qty, inspection_status, qc_required, stock_received_qty)
  VALUES
    (v_grn_b1, 'TEST-COMP-A', 'TEST Shaft (panels demo)', v_uom, 12, 8, 8, 0,
     0, 0, 0, 'Accepted', true, 0);

  -- ===== WO B =====
  INSERT INTO public.work_orders
    (status, priority, source_type, customer_name, component_code, component_name, uom,
     required_qty, work_order_qty, completed_qty, total_operations, notes)
  VALUES
    ('In Process', 'Medium', 'Internal', 'TEST CUSTOMER', 'TEST-COMP-B', 'TEST Bush (close without replacement)', v_uom,
     50, 50, 0, 1, v_marker || '-B')
  RETURNING id INTO v_wo_b;

  INSERT INTO public.work_order_routing_operations (work_order_id, seq_no, operation_code, operation_name, qc_required, outsource_allowed)
  VALUES (v_wo_b, 10, 'TEST-FIN', 'Finishing', true, true) RETURNING id INTO v_opb;

  INSERT INTO public.job_orders
    (status, work_order_id, work_order_operation_id, component_code, component_name, uom, job_order_qty,
     operation_code, operation_name, vendor_code, vendor_name, sent_date, sent_at, released_at, special_instructions)
  VALUES
    ('Released', v_wo_b, v_opb, 'TEST-COMP-B', 'TEST Bush (close without replacement)', v_uom, 50,
     'TEST-FIN', 'Finishing', 'TEST-V3', 'TEST Vendor Finishing', v_today - 6, v_now - interval '6 days', v_now - interval '6 days', v_marker)
  RETURNING id, jo_number INTO v_jo_c, v_jo_a_no;
  INSERT INTO public.job_order_send_entries (job_order_id, work_order_id, work_order_operation_id, qty, uom, status, sent_at)
  VALUES (v_jo_c, v_wo_b, v_opb, 50, v_uom, 'Active', v_now - interval '6 days');

  -- All 50 returned: accepted 44, rejected 6 and none of it reusable (replacement needed)
  INSERT INTO public.grn
    (status, source_type, source_id, source_reference_no, work_order_id, component_code, component_name, uom,
     po_jo_qty, received_qty, accepted_qty, rejected_qty, supplier_name, remarks)
  VALUES
    ('Inspected', 'JO', v_jo_c, v_jo_a_no, v_wo_b, 'TEST-COMP-B', 'TEST Bush (close without replacement)', v_uom,
     50, 50, 44, 6, 'TEST Vendor Finishing', v_marker)
  RETURNING id INTO v_grn_c1;
  INSERT INTO public.grn_line_items
    (grn_id, item_code, item_name, uom, ordered_qty, received_qty, accepted_qty, rejected_qty,
     rework_qty, non_reusable_qty, rework_sent_qty, inspection_status, qc_required, stock_received_qty)
  VALUES
    (v_grn_c1, 'TEST-COMP-B', 'TEST Bush (close without replacement)', v_uom, 50, 50, 44, 6,
     0, 6, 0, 'Rejected', true, 0);

  RAISE NOTICE 'Created test Work Orders. WO A id=%, WO B id=%. Find them in Work Orders by Component TEST-COMP-A / TEST-COMP-B.', v_wo_a, v_wo_b;
END $$;

-- Shows the two new Work Order numbers.
SELECT wo_number, component_code, work_order_qty, status, notes
  FROM public.work_orders
 WHERE notes LIKE 'TEST-EXEC-PANELS-SEED%'
 ORDER BY notes;
