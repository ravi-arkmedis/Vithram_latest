-- ============================================================
-- 140_grn_qc_corrections_and_jo_destination.sql
-- Run manually in the Supabase SQL Editor AFTER 139_grn_qc_audit_and_rejection_remarks.sql.
--
-- 1. grn_jo_destination(grn_id)       - where cleared quantity of a Job Order return goes, derived from the
--                                       linked JO -> Work Order -> routing records (never a manual flag):
--                                         STORES        final process of the Work Order routing
--                                         NEXT_PROCESS  an intermediate process (follows the next-process/WIP flow)
--                                         UNKNOWN       a link is missing (reason is returned, nothing is assumed)
--                                       It also reports whether the next process has already been started
--                                       (next_process_used).
-- 2. grn_line_stores_ready_qty(line)  - Ready to Add for one Item line:
--                                       QC-cleared Accepted Qty - Received into Stock Qty, and 0 for Job Order
--                                       returns whose destination is not STORES. Existing grn_line_ready_qty()
--                                       is reused unchanged.
-- 3. grn_refresh_ready_flag() and grn_receive_into_stock() now use (2). Both are otherwise identical to
--    scripts 121 / 136.
-- 4. grn_save_qc()                    - same signature as script 139, plus:
--      * Correction Reason (separate from QC Remarks) is required when an already-saved Accepted or
--        Rejected Qty is reduced / reclassified.
--      * Once stock has been received from an Item line (or the JO's next process has started) the saved
--        Accepted / Rejected Qty of THAT line can no longer be reduced. Remaining Pending QC quantity can
--        still be inspected (cumulative totals can only go up).
--      * A stale screen is rejected: if the line's saved result no longer matches what the user loaded,
--        nothing is saved.
--      * Unchanged lines are skipped, so a repeated save changes and records nothing.
--      * Audit rows (grn_qc_audit, script 139) record previous result, new result, correction reason,
--        authenticated user and time for every changed line, in the same transaction as the save.
--
-- No existing data is modified. Saving QC never touches Current Stock. Safe to run again.
-- ============================================================

-- 1. Job Order return destination ------------------------------------------
CREATE OR REPLACE FUNCTION public.grn_jo_destination(p_grn_id uuid) RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_grn    public.grn%ROWTYPE;
  v_jo     jsonb;
  v_wo_id  uuid;
  v_code   text;
  v_cnt    integer;
  v_exec   public.work_order_operation_executions%ROWTYPE;
  v_next   public.work_order_operation_executions%ROWTYPE;
  v_used   boolean := false;
BEGIN
  SELECT * INTO v_grn FROM public.grn WHERE id = p_grn_id;
  IF NOT FOUND OR v_grn.source_type IS DISTINCT FROM 'JO' THEN
    RETURN jsonb_build_object('destination', 'STORES', 'next_process_used', false, 'reason', NULL);
  END IF;

  SELECT to_jsonb(j) INTO v_jo FROM public.job_orders j WHERE j.id = v_grn.source_id;
  IF v_jo IS NULL THEN
    RETURN jsonb_build_object('destination', 'UNKNOWN', 'next_process_used', false,
      'reason', 'The linked Job Order could not be found, so the destination of this return cannot be determined.');
  END IF;

  v_wo_id := NULLIF(v_jo->>'work_order_id', '')::uuid;
  IF v_wo_id IS NULL THEN
    RETURN jsonb_build_object('destination', 'UNKNOWN', 'next_process_used', false,
      'reason', 'No Work Order is linked to this Job Order, so the destination of this return cannot be determined.');
  END IF;

  v_code := NULLIF(btrim(coalesce(v_jo->>'operation_code', '')), '');
  IF v_code IS NULL THEN
    RETURN jsonb_build_object('destination', 'UNKNOWN', 'next_process_used', false,
      'reason', 'No process is recorded on this Job Order, so the destination of this return cannot be determined.');
  END IF;

  SELECT count(*) INTO v_cnt
    FROM public.work_order_operation_executions e
   WHERE e.work_order_id = v_wo_id AND lower(btrim(e.operation_code)) = lower(v_code);
  IF v_cnt = 0 THEN
    RETURN jsonb_build_object('destination', 'UNKNOWN', 'next_process_used', false,
      'reason', 'The Job Order process (' || v_code || ') was not found in the Work Order routing.');
  END IF;
  IF v_cnt > 1 THEN
    RETURN jsonb_build_object('destination', 'UNKNOWN', 'next_process_used', false,
      'reason', 'The Job Order process (' || v_code || ') appears more than once in the Work Order routing, so its position is ambiguous.');
  END IF;

  SELECT * INTO v_exec
    FROM public.work_order_operation_executions e
   WHERE e.work_order_id = v_wo_id AND lower(btrim(e.operation_code)) = lower(v_code);

  SELECT * INTO v_next
    FROM public.work_order_operation_executions e
   WHERE e.work_order_id = v_wo_id AND e.seq_no > v_exec.seq_no
   ORDER BY e.seq_no
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('destination', 'STORES', 'next_process_used', false, 'reason', NULL);
  END IF;

  v_used := v_next.actual_start IS NOT NULL
         OR v_next.status IN ('In Progress', 'Completed')
         OR EXISTS (
              SELECT 1 FROM public.wip_production_sessions s
               WHERE s.execution_id = v_next.id
                 AND (s.operation_started_at IS NOT NULL OR coalesce(s.good_qty, 0) > 0)
            );

  RETURN jsonb_build_object('destination', 'NEXT_PROCESS', 'next_process_used', v_used,
    'reason', 'Intermediate process: cleared quantity follows the next process (' || v_next.operation_code || '), not Stores.');
END;
$$;

-- 2. Ready to Add for one Item line ----------------------------------------
CREATE OR REPLACE FUNCTION public.grn_line_stores_ready_qty(p_line_id uuid) RETURNS numeric
LANGUAGE plpgsql
AS $$
DECLARE
  v_line public.grn_line_items%ROWTYPE;
  v_base numeric;
  v_src  text;
BEGIN
  SELECT * INTO v_line FROM public.grn_line_items WHERE id = p_line_id;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;
  v_base := public.grn_line_ready_qty(
    v_line.qc_required, v_line.inspection_status, v_line.received_qty, v_line.accepted_qty, v_line.stock_received_qty
  );
  IF v_base <= 0 THEN
    RETURN 0;
  END IF;
  SELECT source_type INTO v_src FROM public.grn WHERE id = v_line.grn_id;
  IF v_src = 'JO' AND (public.grn_jo_destination(v_line.grn_id)->>'destination') <> 'STORES' THEN
    RETURN 0;
  END IF;
  RETURN v_base;
END;
$$;

-- 3a. Ready for Stores flag (script 121, with the destination-aware quantity) -
CREATE OR REPLACE FUNCTION public.grn_refresh_ready_flag(p_grn_id uuid) RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_ready boolean;
BEGIN
  SELECT (
           g.status <> 'Draft'
           AND NOT EXISTS (
             SELECT 1 FROM public.stores_transactions st
              WHERE st.source_type = 'GRN'
                AND st.source_id::text = g.id::text
                AND st.transaction_type = 'GRN_ACCEPTED'
           )
           AND EXISTS (
             SELECT 1 FROM public.grn_line_items li
              WHERE li.grn_id = g.id
                AND public.grn_line_stores_ready_qty(li.id) > 0
           )
         )
    INTO v_ready
    FROM public.grn g
   WHERE g.id = p_grn_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  UPDATE public.grn
     SET ready_for_stores = coalesce(v_ready, false)
   WHERE id = p_grn_id
     AND ready_for_stores IS DISTINCT FROM coalesce(v_ready, false);
END;
$$;

-- 3b. Receive into Stock (script 136, with the destination-aware quantity) ---
CREATE OR REPLACE FUNCTION public.grn_receive_into_stock(
  p_grn_id      uuid,
  p_destination text,
  p_expected    jsonb,
  p_user_id     uuid,
  p_user_name   text
) RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_grn     public.grn%ROWTYPE;
  v_line    public.grn_line_items%ROWTYPE;
  v_dest    text;
  v_ready   numeric;
  v_exp     numeric;
  v_inv_id  uuid;
  v_inv_nm  text;
  v_before  numeric;
  v_after   numeric;
  v_added   jsonb := '[]'::jsonb;
  v_any     boolean := false;
BEGIN
  SELECT * INTO v_grn FROM public.grn WHERE id = p_grn_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GRN not found.';
  END IF;
  IF v_grn.status = 'Draft' THEN
    RAISE EXCEPTION 'A Draft GRN cannot be received into stock. Create the GRN first.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.stores_transactions st
     WHERE st.source_type = 'GRN' AND st.source_id::text = v_grn.id::text AND st.transaction_type = 'GRN_ACCEPTED'
  ) THEN
    RAISE EXCEPTION 'This GRN was already accepted into inventory under the earlier process.';
  END IF;

  v_dest := coalesce(nullif(btrim(p_destination), ''), 'Stores');

  FOR v_line IN
    SELECT * FROM public.grn_line_items WHERE grn_id = p_grn_id ORDER BY lower(btrim(item_code)), id
  LOOP
    v_ready := public.grn_line_stores_ready_qty(v_line.id);

    IF p_expected IS NOT NULL AND jsonb_typeof(p_expected) = 'array' THEN
      SELECT coalesce(sum((x->>'qty')::numeric), 0) INTO v_exp
        FROM jsonb_array_elements(p_expected) x
       WHERE (x->>'line_id')::uuid = v_line.id;
      IF round(v_exp, 3) <> round(v_ready, 3) THEN
        RAISE EXCEPTION 'The quantities ready for this GRN changed after you opened it (another user or QC may have updated it). Nothing was added - reload the GRN and try again.';
      END IF;
    END IF;

    IF v_ready <= 0 THEN
      CONTINUE;
    END IF;

    SELECT id, item_name, coalesce(current_stock, 0)
      INTO v_inv_id, v_inv_nm, v_before
      FROM public.inventory_items
     WHERE lower(btrim(item_code)) = lower(btrim(v_line.item_code))
     ORDER BY id
     LIMIT 1
       FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Item % was not found in Inventory Items, so it cannot be received into stock.', v_line.item_code;
    END IF;

    v_after := v_before + v_ready;

    UPDATE public.inventory_items SET current_stock = v_after WHERE id = v_inv_id;

    INSERT INTO public.stores_transactions (
      transaction_type, inventory_item_id, item_code, item_name, uom,
      qty_change, stock_before, stock_after,
      source_type, source_id, source_reference_no,
      store_location, remarks, transaction_date, created_by,
      grn_line_item_id
    ) VALUES (
      'GRN_RECEIPT', v_inv_id, v_line.item_code, coalesce(v_line.item_name, v_inv_nm), v_line.uom,
      v_ready, v_before, v_after,
      'GRN', v_grn.id, coalesce(nullif(v_grn.grn_number, ''), v_grn.source_reference_no),
      v_dest,
      'Received into stock from GRN ' || coalesce(v_grn.grn_number, '') ||
        CASE WHEN v_grn.source_reference_no IS NOT NULL THEN ' (PO ' || v_grn.source_reference_no || ')' ELSE '' END ||
        CASE WHEN p_user_name IS NOT NULL THEN ' by ' || p_user_name ELSE '' END,
      CURRENT_DATE, p_user_id,
      v_line.id
    );

    UPDATE public.grn_line_items
       SET stock_received_qty = coalesce(stock_received_qty, 0) + v_ready
     WHERE id = v_line.id;

    v_any := true;
    v_added := v_added || jsonb_build_object(
      'line_id', v_line.id, 'item_code', v_line.item_code, 'qty', v_ready,
      'stock_before', v_before, 'stock_after', v_after, 'destination', v_dest
    );
  END LOOP;

  IF NOT v_any THEN
    RAISE EXCEPTION 'Nothing is ready to add to inventory on this GRN.';
  END IF;

  UPDATE public.grn SET updated_by = p_user_id WHERE id = p_grn_id;

  RETURN v_added;
END;
$$;

-- 4. Save QC Results --------------------------------------------------------
CREATE OR REPLACE FUNCTION public.grn_save_qc(
  p_grn_id         uuid,
  p_inspector_name text,
  p_lines          jsonb,
  p_user_id        uuid,
  p_user_name      text
) RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_grn       public.grn%ROWTYPE;
  v_line      public.grn_line_items%ROWTYPE;
  e           jsonb;
  v_acc       numeric;
  v_rej       numeric;
  v_prev_acc  numeric;
  v_prev_rej  numeric;
  v_exp_acc   numeric;
  v_exp_rej   numeric;
  v_remarks   text;
  v_reason    text;
  v_status    text;
  v_corr      boolean;
  v_protected boolean;
  v_tot_acc   numeric;
  v_tot_rej   numeric;
  v_qc_count  integer;
  v_pending   integer;
  v_next_used boolean := false;
  v_changes   jsonb := '[]'::jsonb;
BEGIN
  IF btrim(coalesce(p_inspector_name, '')) = '' THEN
    RAISE EXCEPTION 'Inspector Name is required.';
  END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Enter QC results for at least one item.';
  END IF;

  SELECT * INTO v_grn FROM public.grn WHERE id = p_grn_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GRN not found.';
  END IF;
  IF v_grn.status = 'Draft' THEN
    RAISE EXCEPTION 'A Draft GRN cannot be inspected. Create the GRN first.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.stores_transactions st
     WHERE st.source_type = 'GRN' AND st.source_id::text = v_grn.id::text AND st.transaction_type = 'GRN_ACCEPTED'
  ) THEN
    RAISE EXCEPTION 'This GRN was already accepted into inventory under the earlier process and cannot be inspected again.';
  END IF;

  IF v_grn.source_type = 'JO' THEN
    v_next_used := coalesce((public.grn_jo_destination(p_grn_id)->>'next_process_used')::boolean, false);
  END IF;

  FOR e IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    SELECT * INTO v_line
      FROM public.grn_line_items
     WHERE id = (e->>'id')::uuid AND grn_id = p_grn_id
       FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'An item line was not found on this GRN.';
    END IF;
    IF v_line.qc_required IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Item % does not require QC, so no QC result can be recorded for it.', v_line.item_code;
    END IF;

    IF coalesce(btrim(e->>'accepted_qty'), '') = '' OR coalesce(btrim(e->>'rejected_qty'), '') = '' THEN
      RAISE EXCEPTION 'Enter both Accepted Qty and Rejected Qty for %.', v_line.item_code;
    END IF;
    v_acc := (e->>'accepted_qty')::numeric;
    v_rej := (e->>'rejected_qty')::numeric;
    IF v_acc < 0 OR v_rej < 0 THEN
      RAISE EXCEPTION '%: quantities cannot be negative.', v_line.item_code;
    END IF;
    IF round(v_acc, 3) <> v_acc OR round(v_rej, 3) <> v_rej THEN
      RAISE EXCEPTION '%: quantities allow at most 3 decimal places.', v_line.item_code;
    END IF;
    IF round(v_acc + v_rej, 3) > round(coalesce(v_line.received_qty, 0), 3) THEN
      RAISE EXCEPTION '%: Accepted Qty + Rejected Qty cannot be more than the Received Qty (%).',
        v_line.item_code, coalesce(v_line.received_qty, 0)::double precision;
    END IF;

    v_prev_acc := coalesce(v_line.accepted_qty, 0);
    v_prev_rej := coalesce(v_line.rejected_qty, 0);

    -- Stale screen: the saved result must still be what the user loaded.
    v_exp_acc := NULLIF(btrim(coalesce(e->>'expected_accepted', '')), '')::numeric;
    v_exp_rej := NULLIF(btrim(coalesce(e->>'expected_rejected', '')), '')::numeric;
    IF (v_exp_acc IS NOT NULL AND round(v_exp_acc, 3) <> round(v_prev_acc, 3))
       OR (v_exp_rej IS NOT NULL AND round(v_exp_rej, 3) <> round(v_prev_rej, 3)) THEN
      RAISE EXCEPTION '%: the saved QC result changed after you opened this GRN (another user may have updated it or the material was used downstream). Nothing was saved - reload and try again.',
        v_line.item_code;
    END IF;

    v_remarks := NULLIF(btrim(coalesce(e->>'qc_remarks', '')), '');
    v_reason  := NULLIF(btrim(coalesce(e->>'correction_reason', '')), '');

    -- Nothing changed on this line: a repeated save neither updates nor records anything.
    IF round(v_acc, 3) = round(v_prev_acc, 3)
       AND round(v_rej, 3) = round(v_prev_rej, 3)
       AND coalesce(v_remarks, '') = coalesce(NULLIF(btrim(coalesce(v_line.qc_remarks, '')), ''), '') THEN
      CONTINUE;
    END IF;

    v_corr := round(v_acc, 3) < round(v_prev_acc, 3) OR round(v_rej, 3) < round(v_prev_rej, 3);
    v_protected := coalesce(v_line.stock_received_qty, 0) > 0 OR v_next_used;

    IF v_corr AND v_protected THEN
      RAISE EXCEPTION '%: this item has already been used downstream (%), so its saved Accepted / Rejected results cannot be reduced or reclassified. You can still inspect the remaining Pending QC quantity.',
        v_line.item_code,
        CASE WHEN coalesce(v_line.stock_received_qty, 0) > 0 THEN 'stock was received into inventory' ELSE 'the next process has started' END;
    END IF;
    IF v_acc < coalesce(v_line.stock_received_qty, 0) THEN
      RAISE EXCEPTION '%: % has already been added to inventory, so Accepted Qty cannot be lower than that.',
        v_line.item_code, v_line.stock_received_qty::double precision;
    END IF;
    IF v_corr AND v_reason IS NULL THEN
      RAISE EXCEPTION '%: a Correction Reason is required to change an already-saved result.', v_line.item_code;
    END IF;
    IF v_rej > v_prev_rej AND v_remarks IS NULL THEN
      RAISE EXCEPTION '%: QC Remarks are required to explain the rejected quantity.', v_line.item_code;
    END IF;

    v_status := CASE
      WHEN round(v_acc + v_rej, 3) < round(coalesce(v_line.received_qty, 0), 3) THEN 'Pending'
      WHEN v_rej = 0 THEN 'Accepted'
      WHEN v_acc = 0 THEN 'Rejected'
      ELSE 'Partially Accepted'
    END;

    v_changes := v_changes || jsonb_build_array(jsonb_build_object(
      'line_id',           v_line.id,
      'item_code',         v_line.item_code,
      'previous_accepted', v_prev_acc,
      'previous_rejected', v_prev_rej,
      'previous_remarks',  v_line.qc_remarks,
      'accepted_qty',      v_acc,
      'rejected_qty',      v_rej,
      'qc_remarks',        v_remarks,
      'is_correction',     v_corr,
      'correction_reason', CASE WHEN v_corr THEN v_reason ELSE NULL END
    ));

    UPDATE public.grn_line_items
       SET accepted_qty      = v_acc,
           rejected_qty      = v_rej,
           inspection_status = v_status,
           qc_remarks        = v_remarks
     WHERE id = v_line.id;
  END LOOP;

  -- Every submitted line was identical to what is already saved: nothing to record.
  IF jsonb_array_length(v_changes) = 0 THEN
    RETURN;
  END IF;

  SELECT coalesce(sum(accepted_qty) FILTER (WHERE coalesce(inspection_status, 'Pending') <> 'Pending'), 0),
         coalesce(sum(rejected_qty) FILTER (WHERE coalesce(inspection_status, 'Pending') <> 'Pending'), 0),
         count(*),
         count(*) FILTER (WHERE coalesce(inspection_status, 'Pending') = 'Pending')
    INTO v_tot_acc, v_tot_rej, v_qc_count, v_pending
    FROM public.grn_line_items
   WHERE grn_id = p_grn_id AND qc_required IS TRUE;

  UPDATE public.grn
     SET inspector_name  = btrim(p_inspector_name),
         accepted_qty    = v_tot_acc,
         rejected_qty    = v_tot_rej,
         inspection_date = CURRENT_DATE,
         status          = CASE WHEN v_qc_count > 0 AND v_pending = 0 THEN 'Inspected' ELSE status END,
         updated_by      = p_user_id
   WHERE id = p_grn_id;

  INSERT INTO public.grn_qc_audit (grn_id, grn_number, saved_by, saved_by_name, saved_at, inspector_name, changes)
  VALUES (p_grn_id, v_grn.grn_number, p_user_id, p_user_name, now(), btrim(p_inspector_name), v_changes);
END;
$$;
