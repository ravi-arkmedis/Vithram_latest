-- ============================================================
-- 184_qc_jo_receipts_rejection_breakup.sql
-- Run manually in the Supabase SQL Editor AFTER 140, 154 and 182 (and 175-181).
-- Safe to run again. No existing row is modified or deleted.
--
-- QC Inspection - Job Order receipts (original and rework-return GRNs)
--
-- 1. grn_line_items.rework_qty / non_reusable_qty
--      Cumulative portions of the line's Rejected Qty (they must total it). Saved against the exact GRN Item line.
-- 2. grn_line_items.rework_sent_qty
--      Quantity of this line's Rework Qty already sent for rework. Written only by the rework-sending flow; QC only
--      READS it to protect the line. Defaults to 0, so nothing is protected until a rework sending exists.
-- 3. grn.rework_reference
--      Rework Reference (RW-...) of a rework-return GRN. NULL on an original receipt. Written only by the
--      rework-return flow; QC only READS it.
-- 4. grn_line_next_used_qty(line)
--      Accepted quantity of an intermediate-operation line already used by ACTIVE next-operation sendings
--      (job_order_send_entries of this Work Order's next route operation). Draft next-operation JOs have no
--      send entry, so they never reduce anything. Allocated oldest receipt first.
-- 5. grn_jo_is_intermediate(grn) / grn_jo_trace(grn)
--      Exact source resolution: GRN -> sending -> Job Order -> work_order_operation_id -> that Work Order's saved
--      route (work_order_routing_operations). Nothing is guessed; every gap is returned as a reason.
-- 6. grn_line_stores_ready_qty(line)
--      Same as script 140, plus: Ready to Add is 0 when the exact route position is an intermediate operation.
--      The final operation (no later route operation) keeps the existing behaviour.
-- 7. grn_save_qc(...)
--      Same signature as script 140. Additions (Job Order receipts only; Purchase Order behaviour is unchanged):
--        * blocked unless the source links resolve (grn_jo_trace)
--        * Rework Qty + Non-reusable Qty must equal Rejected Qty
--        * reductions / reclassification of saved results or breakup are blocked once THAT line was used by a
--          next-operation sending, a rework sending or stock posting
--        * breakup old/new values are kept in the existing grn_qc_audit rows
-- 8. jo_qc_rejection_summary (view)
--      Per Job Order: Rework Qty, Rework Sent Qty, Rework Pending Qty and Non-reusable Qty from saved QC results.
--
-- Saving QC never touches Current Stock.
-- ============================================================

-- 1-3. Columns --------------------------------------------------------------
ALTER TABLE public.grn_line_items ADD COLUMN IF NOT EXISTS rework_qty       numeric(14,3) NOT NULL DEFAULT 0;
ALTER TABLE public.grn_line_items ADD COLUMN IF NOT EXISTS non_reusable_qty numeric(14,3) NOT NULL DEFAULT 0;
ALTER TABLE public.grn_line_items ADD COLUMN IF NOT EXISTS rework_sent_qty  numeric(14,3) NOT NULL DEFAULT 0;
ALTER TABLE public.grn            ADD COLUMN IF NOT EXISTS rework_reference text;

-- 4. Accepted quantity of a line already used by next-operation sendings -----
CREATE OR REPLACE FUNCTION public.grn_line_next_used_qty(p_line_id uuid) RETURNS numeric
LANGUAGE plpgsql
AS $$
DECLARE
  v_src      text;
  v_src_id   uuid;
  v_wo_id    uuid;
  v_op_id    uuid;
  v_op_seq   integer;
  v_next_id  uuid;
  v_sent     numeric;
  v_used     numeric;
BEGIN
  SELECT g.source_type, g.source_id
    INTO v_src, v_src_id
    FROM public.grn_line_items li
    JOIN public.grn g ON g.id = li.grn_id
   WHERE li.id = p_line_id;
  IF NOT FOUND OR v_src IS DISTINCT FROM 'JO' THEN
    RETURN 0;
  END IF;

  SELECT j.work_order_id, j.work_order_operation_id
    INTO v_wo_id, v_op_id
    FROM public.job_orders j
   WHERE j.id = v_src_id;
  IF NOT FOUND OR v_wo_id IS NULL OR v_op_id IS NULL THEN
    RETURN 0;
  END IF;

  SELECT o.seq_no INTO v_op_seq
    FROM public.work_order_routing_operations o
   WHERE o.id = v_op_id AND o.work_order_id = v_wo_id;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  SELECT o.id INTO v_next_id
    FROM public.work_order_routing_operations o
   WHERE o.work_order_id = v_wo_id AND o.seq_no > v_op_seq
   ORDER BY o.seq_no, o.id
   LIMIT 1;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  SELECT coalesce(sum(e.qty), 0) INTO v_sent
    FROM public.job_order_send_entries e
    JOIN public.job_orders nj ON nj.id = e.job_order_id
   WHERE e.status = 'Active'
     AND nj.work_order_id = v_wo_id
     AND nj.work_order_operation_id = v_next_id;
  IF v_sent <= 0 THEN
    RETURN 0;
  END IF;

  SELECT x.used INTO v_used
    FROM (
      SELECT t.id, LEAST(t.acc, GREATEST(0, v_sent - t.before_qty)) AS used
        FROM (
          SELECT li.id,
                 coalesce(li.accepted_qty, 0) AS acc,
                 coalesce(sum(coalesce(li.accepted_qty, 0)) OVER (
                   ORDER BY g.created_at, g.id, li.created_at, li.id
                   ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
                 ), 0) AS before_qty
            FROM public.grn_line_items li
            JOIN public.grn g ON g.id = li.grn_id
            JOIN public.job_orders pj ON pj.id = g.source_id
           WHERE g.source_type = 'JO'
             AND g.status <> 'Draft'
             AND li.qc_required IS TRUE
             AND pj.work_order_id = v_wo_id
             AND pj.work_order_operation_id = v_op_id
        ) t
    ) x
   WHERE x.id = p_line_id;

  RETURN coalesce(v_used, 0);
END;
$$;

-- 5a. Is the receipt's exact route position an intermediate operation? -------
CREATE OR REPLACE FUNCTION public.grn_jo_is_intermediate(p_grn_id uuid) RETURNS boolean
LANGUAGE plpgsql
AS $$
DECLARE
  v_src_id uuid;
  v_src    text;
  v_wo_id  uuid;
  v_op_id  uuid;
  v_seq    integer;
BEGIN
  SELECT g.source_type, g.source_id INTO v_src, v_src_id FROM public.grn g WHERE g.id = p_grn_id;
  IF NOT FOUND OR v_src IS DISTINCT FROM 'JO' THEN
    RETURN false;
  END IF;
  SELECT j.work_order_id, j.work_order_operation_id INTO v_wo_id, v_op_id FROM public.job_orders j WHERE j.id = v_src_id;
  IF NOT FOUND OR v_wo_id IS NULL OR v_op_id IS NULL THEN
    RETURN false;
  END IF;
  SELECT o.seq_no INTO v_seq FROM public.work_order_routing_operations o WHERE o.id = v_op_id AND o.work_order_id = v_wo_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.work_order_routing_operations o WHERE o.work_order_id = v_wo_id AND o.seq_no > v_seq
  );
END;
$$;

-- 5b. Exact source resolution of a Job Order receipt -------------------------
CREATE OR REPLACE FUNCTION public.grn_jo_trace(p_grn_id uuid) RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_grn        public.grn%ROWTYPE;
  v_jo         public.job_orders%ROWTYPE;
  v_op         public.work_order_routing_operations%ROWTYPE;
  v_next       public.work_order_routing_operations%ROWTYPE;
  v_wo_no      text;
  v_rework_ref text;
  v_reasons    jsonb := '[]'::jsonb;
  v_op_found   boolean := false;
  v_has_next   boolean := false;
  v_lines      jsonb := '[]'::jsonb;
  v_line_cnt   integer;
BEGIN
  SELECT * INTO v_grn FROM public.grn WHERE id = p_grn_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('applicable', false, 'resolved', false, 'op_resolved', false,
      'reasons', jsonb_build_array('The receipt could not be found.'));
  END IF;
  IF v_grn.source_type IS DISTINCT FROM 'JO' THEN
    RETURN jsonb_build_object('applicable', false, 'resolved', true, 'op_resolved', false, 'reasons', '[]'::jsonb);
  END IF;

  v_rework_ref := NULLIF(btrim(coalesce(v_grn.rework_reference, '')), '');

  SELECT * INTO v_jo FROM public.job_orders WHERE id = v_grn.source_id;
  IF NOT FOUND THEN
    v_reasons := v_reasons || to_jsonb('The linked Job Order could not be found.'::text);
  ELSE
    IF v_jo.work_order_id IS NULL THEN
      v_reasons := v_reasons || to_jsonb('No Work Order is linked to this Job Order.'::text);
    ELSE
      SELECT wo.wo_number INTO v_wo_no FROM public.work_orders wo WHERE wo.id = v_jo.work_order_id;
      IF NOT FOUND THEN
        v_reasons := v_reasons || to_jsonb('The Work Order linked to this Job Order could not be found.'::text);
      END IF;
    END IF;

    IF v_jo.work_order_operation_id IS NULL THEN
      v_reasons := v_reasons || to_jsonb('This Job Order is not linked to an exact Work Order operation, so its process cannot be determined.'::text);
    ELSE
      SELECT * INTO v_op FROM public.work_order_routing_operations WHERE id = v_jo.work_order_operation_id;
      IF NOT FOUND THEN
        v_reasons := v_reasons || to_jsonb('The Work Order operation linked to this Job Order could not be found in the saved route.'::text);
      ELSIF v_op.work_order_id IS DISTINCT FROM v_jo.work_order_id THEN
        v_reasons := v_reasons || to_jsonb('The linked operation does not belong to the Work Order of this Job Order.'::text);
      ELSE
        v_op_found := true;
      END IF;
    END IF;

    IF v_rework_ref IS NULL THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.job_order_send_entries e WHERE e.job_order_id = v_jo.id AND e.status = 'Active'
      ) THEN
        v_reasons := v_reasons || to_jsonb('No active sending was found for this Job Order, so the original sending of this receipt cannot be identified.'::text);
      END IF;
    END IF;
  END IF;

  SELECT count(*) INTO v_line_cnt FROM public.grn_line_items WHERE grn_id = p_grn_id;
  IF v_line_cnt = 0 THEN
    v_reasons := v_reasons || to_jsonb('This receipt has no Item lines, so there is nothing to inspect.'::text);
  END IF;

  IF v_op_found THEN
    SELECT * INTO v_next
      FROM public.work_order_routing_operations o
     WHERE o.work_order_id = v_jo.work_order_id AND o.seq_no > v_op.seq_no
     ORDER BY o.seq_no, o.id
     LIMIT 1;
    v_has_next := FOUND;

    IF v_has_next THEN
      SELECT coalesce(jsonb_agg(
               jsonb_build_object(
                 'line_id', li.id,
                 'next_used_qty', u.used,
                 'ready_next_qty', GREATEST(0, coalesce(li.accepted_qty, 0) - u.used)
               ) ORDER BY li.created_at, li.id), '[]'::jsonb)
        INTO v_lines
        FROM public.grn_line_items li
       CROSS JOIN LATERAL (SELECT public.grn_line_next_used_qty(li.id) AS used) u
       WHERE li.grn_id = p_grn_id AND li.qc_required IS TRUE;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'applicable',       true,
    'resolved',         jsonb_array_length(v_reasons) = 0,
    'op_resolved',      v_op_found,
    'reasons',          v_reasons,
    'jo_number',        v_jo.jo_number,
    'wo_number',        v_wo_no,
    'operation_code',   CASE WHEN v_op_found THEN v_op.operation_code ELSE NULL END,
    'operation_name',   CASE WHEN v_op_found THEN v_op.operation_name ELSE NULL END,
    'rework_reference', v_rework_ref,
    'is_final',         v_op_found AND NOT v_has_next,
    'output_mode',      CASE WHEN NOT v_op_found THEN NULL WHEN v_has_next THEN 'NEXT_PROCESS' ELSE 'FINAL' END,
    'next_operation',   CASE WHEN v_has_next THEN v_next.operation_code ELSE NULL END,
    'lines',            v_lines
  );
END;
$$;

-- 6. Ready to Add for one Item line (script 140 + intermediate-operation rule) -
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
  IF v_src = 'JO' THEN
    IF (public.grn_jo_destination(v_line.grn_id)->>'destination') <> 'STORES' THEN
      RETURN 0;
    END IF;
    -- An intermediate operation's accepted output goes to the next process, never to Stores.
    IF public.grn_jo_is_intermediate(v_line.grn_id) THEN
      RETURN 0;
    END IF;
  END IF;
  RETURN v_base;
END;
$$;

-- 7. Save QC Results (script 140 + Job Order source block + rejection breakup) -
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
  v_grn         public.grn%ROWTYPE;
  v_line        public.grn_line_items%ROWTYPE;
  e             jsonb;
  v_acc         numeric;
  v_rej         numeric;
  v_rw          numeric;
  v_nr          numeric;
  v_prev_acc    numeric;
  v_prev_rej    numeric;
  v_prev_rw     numeric;
  v_prev_nr     numeric;
  v_exp_acc     numeric;
  v_exp_rej     numeric;
  v_exp_rw      numeric;
  v_exp_nr      numeric;
  v_remarks     text;
  v_reason      text;
  v_status      text;
  v_corr        boolean;
  v_reduces     boolean;
  v_protected   boolean;
  v_used_why    text;
  v_next_line   numeric;
  v_tot_acc     numeric;
  v_tot_rej     numeric;
  v_qc_count    integer;
  v_pending     integer;
  v_next_used   boolean := false;
  v_trace       jsonb;
  v_changes     jsonb := '[]'::jsonb;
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
    v_trace := public.grn_jo_trace(p_grn_id);
    IF coalesce((v_trace->>'resolved')::boolean, false) IS NOT TRUE THEN
      RAISE EXCEPTION 'This Job Order receipt cannot be inspected until its source links are resolved: %',
        coalesce((SELECT string_agg(r #>> '{}', ' ') FROM jsonb_array_elements(v_trace->'reasons') r), 'the source could not be resolved.');
    END IF;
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
    v_prev_rw  := coalesce(v_line.rework_qty, 0);
    v_prev_nr  := coalesce(v_line.non_reusable_qty, 0);

    -- Rejection breakup (Job Order receipts only): Rework Qty + Non-reusable Qty = Rejected Qty.
    v_rw := NULLIF(btrim(coalesce(e->>'rework_qty', '')), '')::numeric;
    v_nr := NULLIF(btrim(coalesce(e->>'non_reusable_qty', '')), '')::numeric;
    IF v_grn.source_type = 'JO' THEN
      IF v_rej = 0 THEN
        v_rw := coalesce(v_rw, 0);
        v_nr := coalesce(v_nr, 0);
        IF v_rw <> 0 OR v_nr <> 0 THEN
          RAISE EXCEPTION '%: Rework Qty and Non-reusable Qty must be 0 when Rejected Qty is 0.', v_line.item_code;
        END IF;
      ELSE
        IF v_rw IS NULL OR v_nr IS NULL THEN
          RAISE EXCEPTION '%: enter Rework Qty and Non-reusable Qty - together they must equal the Rejected Qty.', v_line.item_code;
        END IF;
        IF v_rw < 0 OR v_nr < 0 THEN
          RAISE EXCEPTION '%: Rework Qty and Non-reusable Qty must be zero or more.', v_line.item_code;
        END IF;
        IF round(v_rw, 3) <> v_rw OR round(v_nr, 3) <> v_nr THEN
          RAISE EXCEPTION '%: quantities allow at most 3 decimal places.', v_line.item_code;
        END IF;
        IF round(v_rw + v_nr, 3) <> round(v_rej, 3) THEN
          RAISE EXCEPTION '%: Rework Qty (%) + Non-reusable Qty (%) must equal the Rejected Qty (%).',
            v_line.item_code, v_rw::double precision, v_nr::double precision, v_rej::double precision;
        END IF;
      END IF;
    ELSE
      IF coalesce(v_rw, 0) <> 0 OR coalesce(v_nr, 0) <> 0 THEN
        RAISE EXCEPTION '%: Rework Qty and Non-reusable Qty apply to Job Order receipts only.', v_line.item_code;
      END IF;
      v_rw := v_prev_rw;
      v_nr := v_prev_nr;
    END IF;

    -- Stale screen: the saved result must still be what the user loaded.
    v_exp_acc := NULLIF(btrim(coalesce(e->>'expected_accepted', '')), '')::numeric;
    v_exp_rej := NULLIF(btrim(coalesce(e->>'expected_rejected', '')), '')::numeric;
    v_exp_rw  := NULLIF(btrim(coalesce(e->>'expected_rework', '')), '')::numeric;
    v_exp_nr  := NULLIF(btrim(coalesce(e->>'expected_non_reusable', '')), '')::numeric;
    IF (v_exp_acc IS NOT NULL AND round(v_exp_acc, 3) <> round(v_prev_acc, 3))
       OR (v_exp_rej IS NOT NULL AND round(v_exp_rej, 3) <> round(v_prev_rej, 3))
       OR (v_exp_rw  IS NOT NULL AND round(v_exp_rw, 3)  <> round(v_prev_rw, 3))
       OR (v_exp_nr  IS NOT NULL AND round(v_exp_nr, 3)  <> round(v_prev_nr, 3)) THEN
      RAISE EXCEPTION '%: the saved QC result changed after you opened this GRN (another user may have updated it or the material was used downstream). Nothing was saved - reload and try again.',
        v_line.item_code;
    END IF;

    v_remarks := NULLIF(btrim(coalesce(e->>'qc_remarks', '')), '');
    v_reason  := NULLIF(btrim(coalesce(e->>'correction_reason', '')), '');

    -- Nothing changed on this line: a repeated save neither updates nor records anything.
    IF round(v_acc, 3) = round(v_prev_acc, 3)
       AND round(v_rej, 3) = round(v_prev_rej, 3)
       AND round(v_rw, 3)  = round(v_prev_rw, 3)
       AND round(v_nr, 3)  = round(v_prev_nr, 3)
       AND coalesce(v_remarks, '') = coalesce(NULLIF(btrim(coalesce(v_line.qc_remarks, '')), ''), '') THEN
      CONTINUE;
    END IF;

    v_reduces := round(v_acc, 3) < round(v_prev_acc, 3)
              OR round(v_rej, 3) < round(v_prev_rej, 3)
              OR round(v_rw, 3)  < round(v_prev_rw, 3)
              OR round(v_nr, 3)  < round(v_prev_nr, 3);
    v_corr := v_reduces;

    -- Downstream use of THIS line: stock posting, rework sending, or next-operation sending.
    v_used_why := NULL;
    IF coalesce(v_line.stock_received_qty, 0) > 0 THEN
      v_used_why := 'stock was received into inventory from it';
    ELSIF coalesce(v_line.rework_sent_qty, 0) > 0 THEN
      v_used_why := 'it was already sent for rework';
    ELSE
      v_next_line := CASE WHEN v_grn.source_type = 'JO' THEN public.grn_line_next_used_qty(v_line.id) ELSE 0 END;
      IF v_next_line > 0 THEN
        v_used_why := 'its output was already sent to the next operation';
      ELSIF v_next_used AND v_prev_acc > 0 THEN
        v_used_why := 'the next process has started';
      END IF;
    END IF;
    v_protected := v_used_why IS NOT NULL;

    IF v_reduces AND v_protected THEN
      RAISE EXCEPTION '%: this item has already been used downstream (%), so its saved Accepted / Rejected results and rejection breakup cannot be reduced or reclassified. You can still inspect the remaining Pending QC quantity.',
        v_line.item_code, v_used_why;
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
      'line_id',                 v_line.id,
      'item_code',               v_line.item_code,
      'previous_accepted',       v_prev_acc,
      'previous_rejected',       v_prev_rej,
      'previous_rework',         v_prev_rw,
      'previous_non_reusable',   v_prev_nr,
      'previous_remarks',        v_line.qc_remarks,
      'accepted_qty',            v_acc,
      'rejected_qty',            v_rej,
      'rework_qty',              v_rw,
      'non_reusable_qty',        v_nr,
      'qc_remarks',              v_remarks,
      'is_correction',           v_corr,
      'correction_reason',       CASE WHEN v_corr THEN v_reason ELSE NULL END
    ));

    UPDATE public.grn_line_items
       SET accepted_qty      = v_acc,
           rejected_qty      = v_rej,
           rework_qty        = v_rw,
           non_reusable_qty  = v_nr,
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

-- 8. Rework / replacement feed per Job Order ----------------------------------
CREATE OR REPLACE VIEW public.jo_qc_rejection_summary AS
SELECT g.source_id                                              AS job_order_id,
       j.work_order_id                                          AS work_order_id,
       j.work_order_operation_id                                AS work_order_operation_id,
       coalesce(sum(li.rework_qty), 0)                          AS rework_qty,
       coalesce(sum(li.rework_sent_qty), 0)                     AS rework_sent_qty,
       coalesce(sum(GREATEST(li.rework_qty - li.rework_sent_qty, 0)), 0) AS rework_pending_qty,
       coalesce(sum(li.non_reusable_qty), 0)                    AS non_reusable_qty
  FROM public.grn g
  JOIN public.grn_line_items li ON li.grn_id = g.id
  JOIN public.job_orders j ON j.id = g.source_id
 WHERE g.source_type = 'JO'
   AND g.status <> 'Draft'
   AND li.qc_required IS TRUE
 GROUP BY g.source_id, j.work_order_id, j.work_order_operation_id;
