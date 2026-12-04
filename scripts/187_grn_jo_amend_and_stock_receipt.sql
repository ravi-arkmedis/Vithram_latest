-- ============================================================
-- 187_grn_jo_amend_and_stock_receipt.sql
-- Run manually in the Supabase SQL Editor AFTER 120, 140, 154, 165, 184, 185 and 186.
-- Safe to run again. No existing GRN, QC result, stock transaction or Current Stock value is modified.
--
-- GRN - Job Order returns: Amend GRN and Receive into Stock
--
-- 1. grn_jo_receipt_next_used_qty(grn) / grn_jo_receipt_use(grn)
--      One shared answer to "has this receipt already been used downstream?":
--        qc        a QC result is saved (or the GRN is past 'Created')
--        stock     quantity was posted to Stores
--        rework    rework quantity was sent for rework (grn_line_items.rework_sent_qty > 0)
--        next_op   output was used by an ACTIVE next-operation sending (oldest receipt first;
--                  Draft next-operation Job Orders have no sending so they never count)
--      used = any of the above.
-- 2. trg_grn_date_use_lock (BEFORE UPDATE OF grn_date on grn)
--      The GRN Date of a created GRN cannot be changed once a QC result or stock posting exists.
--      Applies to Purchase Order and Job Order GRNs. Draft -> Created is unaffected.
-- 3. grn_save_jo_receipt(...)  - same signature as script 185. Differences (amend only):
--        * Received Qty and GRN Date are locked once the receipt is used (1.), not only after QC / stock
--        * an amendment cannot clear Invoice Number, Invoice Date or Vehicle No.
--        * GRN Date / quantity-due checks only run when that value actually changes
--        * the Item line is corrected IN PLACE (same line id and created time) instead of deleted and re-inserted
--        * re-sending the exact amendment that was just saved is recognised and returns without a second
--          amendment, history row or balance change
-- 4. grn_receive_into_stock(...) - identical to script 165, plus for Job Order receipts only:
--        * the source must resolve (grn_jo_trace) and must be a FINAL operation
--        * the Stock History remark names the Job Order (and the incoming Rework Reference for an RW return)
-- 5. One-time refresh of the derived Ready for Stores flag of created Job Order GRNs, so it follows the
--    operation-aware rule of script 184 (intermediate output is never "ready for Stores").
-- ============================================================

-- 1a. Accepted / received output of this receipt already used by next-operation sendings --------------
CREATE OR REPLACE FUNCTION public.grn_jo_receipt_next_used_qty(p_grn_id uuid) RETURNS numeric
LANGUAGE plpgsql
AS $$
DECLARE
  v_src     text;
  v_src_id  uuid;
  v_wo_id   uuid;
  v_op_id   uuid;
  v_op_seq  integer;
  v_next_id uuid;
  v_sent    numeric;
  v_used    numeric;
BEGIN
  SELECT g.source_type, g.source_id INTO v_src, v_src_id FROM public.grn g WHERE g.id = p_grn_id;
  IF NOT FOUND OR v_src IS DISTINCT FROM 'JO' THEN
    RETURN 0;
  END IF;

  SELECT j.work_order_id, j.work_order_operation_id INTO v_wo_id, v_op_id
    FROM public.job_orders j WHERE j.id = v_src_id;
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

  SELECT coalesce(sum(x.used_qty), 0) INTO v_used
    FROM (
      SELECT t.grn_id, LEAST(t.out_qty, GREATEST(0, v_sent - t.before_qty)) AS used_qty
        FROM (
          SELECT s.grn_id, s.out_qty,
                 coalesce(sum(s.out_qty) OVER (
                   ORDER BY s.grn_created, s.grn_id, s.line_created, s.line_id
                   ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
                 ), 0) AS before_qty
            FROM (
              SELECT g.id AS grn_id, g.created_at AS grn_created, li.id AS line_id, li.created_at AS line_created,
                     CASE WHEN li.qc_required IS TRUE  THEN coalesce(li.accepted_qty, 0)
                          WHEN li.qc_required IS FALSE THEN coalesce(li.received_qty, 0)
                          ELSE 0 END AS out_qty
                FROM public.grn_line_items li
                JOIN public.grn g ON g.id = li.grn_id
                JOIN public.job_orders pj ON pj.id = g.source_id
               WHERE g.source_type = 'JO'
                 AND g.status <> 'Draft'
                 AND pj.work_order_id = v_wo_id
                 AND pj.work_order_operation_id = v_op_id
            ) s
        ) t
    ) x
   WHERE x.grn_id = p_grn_id;

  RETURN coalesce(v_used, 0);
END;
$$;

-- 1b. Has this receipt been used downstream? ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.grn_jo_receipt_use(p_grn_id uuid) RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_grn    public.grn%ROWTYPE;
  v_qc     boolean;
  v_stock  boolean;
  v_rework boolean;
  v_next   boolean;
BEGIN
  SELECT * INTO v_grn FROM public.grn WHERE id = p_grn_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('qc', false, 'stock', false, 'rework', false, 'next_op', false, 'used', false);
  END IF;

  v_qc :=
       v_grn.status NOT IN ('Draft', 'Created')
    OR coalesce(v_grn.accepted_qty, 0) > 0
    OR coalesce(v_grn.rejected_qty, 0) > 0
    OR v_grn.inspection_date IS NOT NULL
    OR EXISTS (
         SELECT 1 FROM public.grn_line_items li
          WHERE li.grn_id = v_grn.id
            AND (coalesce(li.accepted_qty, 0) > 0 OR coalesce(li.rejected_qty, 0) > 0
                 OR coalesce(li.inspection_status, 'Pending') <> 'Pending')
       );

  v_stock :=
       EXISTS (SELECT 1 FROM public.stores_transactions st
                WHERE st.source_type = 'GRN' AND st.source_id::text = v_grn.id::text)
    OR EXISTS (SELECT 1 FROM public.grn_line_items li
                WHERE li.grn_id = v_grn.id AND coalesce(li.stock_received_qty, 0) > 0);

  v_rework := EXISTS (SELECT 1 FROM public.grn_line_items li
                       WHERE li.grn_id = v_grn.id AND coalesce(li.rework_sent_qty, 0) > 0);

  v_next := public.grn_jo_receipt_next_used_qty(v_grn.id) > 0;

  RETURN jsonb_build_object(
    'qc', v_qc, 'stock', v_stock, 'rework', v_rework, 'next_op', v_next,
    'used', (v_qc OR v_stock OR v_rework OR v_next)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.grn_jo_receipt_use(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.grn_jo_receipt_use(uuid) TO service_role;

-- 2. GRN Date of a created GRN is locked once QC / stock exists ----------------------------------------
CREATE OR REPLACE FUNCTION public.trg_grn_date_use_lock() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status = 'Draft' OR NEW.grn_date IS NOT DISTINCT FROM OLD.grn_date THEN
    RETURN NEW;
  END IF;

  IF OLD.status <> 'Created'
     OR coalesce(OLD.accepted_qty, 0) > 0
     OR coalesce(OLD.rejected_qty, 0) > 0
     OR OLD.inspection_date IS NOT NULL
     OR EXISTS (
          SELECT 1 FROM public.grn_line_items li
           WHERE li.grn_id = OLD.id
             AND (coalesce(li.accepted_qty, 0) > 0 OR coalesce(li.rejected_qty, 0) > 0
                  OR coalesce(li.inspection_status, 'Pending') <> 'Pending'
                  OR coalesce(li.stock_received_qty, 0) > 0)
        )
     OR EXISTS (
          SELECT 1 FROM public.stores_transactions st
           WHERE st.source_type = 'GRN' AND st.source_id::text = OLD.id::text
        )
  THEN
    RAISE EXCEPTION 'GRN Date can no longer be changed: QC results or stock posting already exist for this GRN.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS grn_date_use_lock ON public.grn;
CREATE TRIGGER grn_date_use_lock
  BEFORE UPDATE OF grn_date ON public.grn
  FOR EACH ROW WHEN (OLD.grn_date IS DISTINCT FROM NEW.grn_date)
  EXECUTE FUNCTION public.trg_grn_date_use_lock();

-- 3. Atomic save of a Job Order receipt (script 185 + amend rules) -------------------------------------
CREATE OR REPLACE FUNCTION public.grn_save_jo_receipt(
  p_action           text,
  p_grn_id           uuid,
  p_sending_id       uuid,
  p_header           jsonb,
  p_lines            jsonb,
  p_user_id          uuid,
  p_user_name        text,
  p_reason           text,
  p_request_key      text,
  p_expected_version integer
) RETURNS uuid
LANGUAGE plpgsql
AS $$
DECLARE
  v_entry      public.job_order_send_entries%ROWTYPE;
  v_jo         public.job_orders%ROWTYPE;
  v_grn        public.grn%ROWTYPE;
  v_op         public.work_order_routing_operations%ROWTYPE;
  v_wo_no      text;
  v_id         uuid;
  v_date       date;
  v_sent       date;
  v_today      date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_qty        numeric := 0;
  v_pos        integer := 0;
  v_qc         boolean;
  v_returned   numeric;
  v_line       jsonb;
  v_old_qty    numeric;
  v_use        jsonb;
  v_used       boolean := false;
  v_prev       jsonb;
  v_new        jsonb;
  v_date_chg   boolean := true;
  v_qty_chg    boolean := true;
BEGIN
  IF p_action NOT IN ('draft', 'create', 'amend') THEN
    RAISE EXCEPTION 'Invalid GRN action.';
  END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' THEN
    RAISE EXCEPTION 'Item lines are required.';
  END IF;
  IF p_sending_id IS NULL THEN
    RAISE EXCEPTION 'Select the sending this return is against.';
  END IF;
  IF nullif(btrim(coalesce(p_header->>'rework_reference', '')), '') IS NOT NULL THEN
    RAISE EXCEPTION 'Rework sendings are not recorded in the system yet, so a rework return cannot be created.';
  END IF;

  -- Serialise every receipt against the same sending.
  SELECT * INTO v_entry FROM public.job_order_send_entries WHERE id = p_sending_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The selected sending was not found. Nothing was saved.';
  END IF;

  -- Retry / double click of "Create GRN": return the receipt that already exists.
  IF p_action = 'create' AND p_request_key IS NOT NULL THEN
    SELECT id INTO v_id FROM public.grn WHERE request_key = p_request_key;
    IF FOUND THEN
      RETURN v_id;
    END IF;
  END IF;

  IF p_grn_id IS NOT NULL THEN
    SELECT * INTO v_grn FROM public.grn WHERE id = p_grn_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'GRN not found.';
    END IF;
    IF v_grn.source_type IS DISTINCT FROM 'JO' OR v_grn.source_sending_id IS DISTINCT FROM p_sending_id THEN
      RAISE EXCEPTION 'This GRN does not belong to the selected sending. The source of a saved GRN cannot be changed.';
    END IF;
    IF p_action IN ('draft', 'create') AND v_grn.status <> 'Draft' THEN
      RAISE EXCEPTION 'This GRN has already been created. Use Amend GRN to correct it.';
    END IF;
    IF p_action = 'amend' AND v_grn.status = 'Draft' THEN
      RAISE EXCEPTION 'A draft GRN is edited with Save Draft / Create GRN, not Amend GRN.';
    END IF;
  ELSIF p_action = 'amend' THEN
    RAISE EXCEPTION 'GRN id is required to amend a GRN.';
  END IF;

  -- Source connection: nothing is guessed; every broken link blocks the save.
  IF p_action <> 'amend' AND v_entry.status <> 'Active' THEN
    RAISE EXCEPTION 'The selected sending is % and cannot be received against. Nothing was saved.', v_entry.status;
  END IF;

  SELECT * INTO v_jo FROM public.job_orders WHERE id = v_entry.job_order_id FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The Job Order of the selected sending was not found. Nothing was saved.';
  END IF;
  IF v_entry.work_order_id IS NULL OR v_jo.work_order_id IS DISTINCT FROM v_entry.work_order_id THEN
    RAISE EXCEPTION 'The sending is not linked to the Work Order of its Job Order. Nothing was saved.';
  END IF;
  SELECT wo_number INTO v_wo_no FROM public.work_orders WHERE id = v_entry.work_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The Work Order of the selected sending was not found. Nothing was saved.';
  END IF;
  IF v_entry.work_order_operation_id IS NULL OR v_jo.work_order_operation_id IS DISTINCT FROM v_entry.work_order_operation_id THEN
    RAISE EXCEPTION 'The sending is not linked to the operation of its Job Order. Nothing was saved.';
  END IF;
  SELECT * INTO v_op FROM public.work_order_routing_operations
   WHERE id = v_entry.work_order_operation_id AND work_order_id = v_entry.work_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The Work Order operation of the selected sending was not found in the saved route. Nothing was saved.';
  END IF;
  IF v_entry.vendor_id IS NULL OR v_jo.vendor_id IS DISTINCT FROM v_entry.vendor_id THEN
    RAISE EXCEPTION 'The vendor of the sending does not match its Job Order. Nothing was saved.';
  END IF;
  IF nullif(btrim(coalesce(v_jo.component_code, '')), '') IS NULL THEN
    RAISE EXCEPTION 'The Job Order has no component, so nothing can be received. Nothing was saved.';
  END IF;

  -- GRN Date = actual physical-return date: not in the future, not before the Sent Date of THIS sending.
  v_date := NULLIF(p_header->>'grn_date', '')::date;
  IF v_date IS NULL THEN
    RAISE EXCEPTION 'GRN Date is required.';
  END IF;
  v_sent := (v_entry.sent_at AT TIME ZONE 'Asia/Kolkata')::date;
  IF p_action = 'amend' THEN
    v_date_chg := v_date IS DISTINCT FROM v_grn.grn_date;
  END IF;
  IF v_date_chg THEN
    IF v_date > v_today THEN
      RAISE EXCEPTION 'GRN Date cannot be a future date.';
    END IF;
    IF v_date < v_sent THEN
      RAISE EXCEPTION 'GRN Date cannot be before the Sent Date (%) of the selected sending.', to_char(v_sent, 'DD-Mon-YYYY');
    END IF;
  END IF;

  -- Lines: only the sending's own component, positive quantities, one line.
  FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    IF coalesce(btrim(v_line->>'item_code'), '') = '' THEN
      CONTINUE;
    END IF;
    IF lower(btrim(v_line->>'item_code')) <> lower(btrim(v_jo.component_code)) THEN
      RAISE EXCEPTION 'Item "%" is not the component of the selected sending.', v_line->>'item_code';
    END IF;
    IF coalesce(NULLIF(btrim(v_line->>'received_qty'), '')::numeric, 0) < 0 THEN
      RAISE EXCEPTION 'Received Qty cannot be negative.';
    END IF;
    IF coalesce(NULLIF(btrim(v_line->>'received_qty'), '')::numeric, 0) > 0 THEN
      v_pos := v_pos + 1;
      v_qty := v_qty + (v_line->>'received_qty')::numeric;
      v_qc  := CASE WHEN v_line->>'qc_required' IN ('true', 'false') THEN (v_line->>'qc_required')::boolean END;
    END IF;
  END LOOP;
  IF v_pos > 1 THEN
    RAISE EXCEPTION 'The component appears more than once.';
  END IF;
  IF round(v_qty, 3) <> v_qty THEN
    RAISE EXCEPTION 'Received Qty allows at most 3 decimal places.';
  END IF;

  IF p_action = 'amend' THEN
    SELECT coalesce(sum(received_qty), 0) INTO v_old_qty FROM public.grn_line_items WHERE grn_id = v_grn.id;
    v_qty_chg := round(v_old_qty, 3) <> round(v_qty, 3);
  END IF;

  IF p_action IN ('create', 'amend') THEN
    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'Enter a Received Qty greater than zero.';
    END IF;
    IF v_qty_chg THEN
      v_returned := public.grn_sending_returned_qty(p_sending_id, p_grn_id);
      IF v_qty > v_entry.qty - v_returned THEN
        RAISE EXCEPTION 'Received Qty (%) is above the quantity still due back (%). Another receipt may have been created meanwhile - reload and try again.',
          v_qty::double precision, greatest(0, v_entry.qty - v_returned)::double precision;
      END IF;
    END IF;
  END IF;

  -- ── Amend ────────────────────────────────────────────────────────────────
  IF p_action = 'amend' THEN
    IF btrim(coalesce(p_reason, '')) = '' THEN
      RAISE EXCEPTION 'Reason for Amendment is required.';
    END IF;
    IF NULLIF(btrim(p_header->>'invoice_number'), '') IS NULL
       OR NULLIF(p_header->>'invoice_date', '') IS NULL
       OR NULLIF(btrim(p_header->>'vehicle_no'), '') IS NULL THEN
      RAISE EXCEPTION 'Invoice Number, Invoice Date and Vehicle No. are required and cannot be cleared.';
    END IF;

    v_prev := jsonb_build_object(
      'header', jsonb_build_object(
        'grn_date',       v_grn.grn_date,
        'invoice_number', v_grn.invoice_number,
        'invoice_date',   v_grn.invoice_date,
        'invoice_amount', v_grn.invoice_amount,
        'vehicle_no',     v_grn.vehicle_no,
        'dc_number',      v_grn.dc_number,
        'destination',    v_grn.destination,
        'remarks',        v_grn.remarks
      ),
      'lines', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
                 'item_code', li.item_code, 'item_name', li.item_name,
                 'uom', li.uom, 'received_qty', li.received_qty
               ) ORDER BY li.created_at)
          FROM public.grn_line_items li WHERE li.grn_id = v_grn.id
      ), '[]'::jsonb)
    );

    v_new := jsonb_build_object(
      'header', jsonb_build_object(
        'grn_date',       to_jsonb(v_date),
        'invoice_number', to_jsonb(NULLIF(btrim(p_header->>'invoice_number'), '')),
        'invoice_date',   to_jsonb(NULLIF(p_header->>'invoice_date', '')::date),
        'invoice_amount', to_jsonb(NULLIF(p_header->>'invoice_amount', '')::numeric),
        'vehicle_no',     to_jsonb(NULLIF(btrim(p_header->>'vehicle_no'), '')),
        'dc_number',      to_jsonb(NULLIF(btrim(p_header->>'dc_number'), '')),
        'destination',    to_jsonb(COALESCE(NULLIF(p_header->>'destination', ''), 'Stores')),
        'remarks',        to_jsonb(NULLIF(btrim(p_header->>'remarks'), ''))
      ),
      'lines', jsonb_build_array(jsonb_build_object(
        'item_code', v_jo.component_code, 'item_name', v_jo.component_name,
        'uom', v_jo.uom, 'received_qty', v_qty
      ))
    );

    IF p_expected_version IS DISTINCT FROM v_grn.amendment_count THEN
      -- The very same amendment was just saved (double click / retry): nothing more to do.
      IF p_expected_version = v_grn.amendment_count - 1
         AND EXISTS (
           SELECT 1 FROM public.grn_amendments a
            WHERE a.grn_id = v_grn.id
              AND a.amendment_no = v_grn.amendment_count
              AND a.reason = btrim(p_reason)
              AND a.amended_details = v_new
              AND a.amended_by IS NOT DISTINCT FROM p_user_id
         ) THEN
        RETURN v_grn.id;
      END IF;
      RAISE EXCEPTION 'This GRN was changed after you opened it. Close the form and open it again.';
    END IF;

    v_use  := public.grn_jo_receipt_use(v_grn.id);
    v_used := coalesce((v_use->>'used')::boolean, false);

    IF v_used AND v_qty_chg THEN
      RAISE EXCEPTION 'This receipt is already used (QC result, stock posting, next-operation sending or rework sending), so Received Qty can no longer be changed.';
    END IF;
    IF v_used AND v_date_chg THEN
      RAISE EXCEPTION 'This receipt is already used (QC result, stock posting, next-operation sending or rework sending), so GRN Date can no longer be changed.';
    END IF;

    IF v_prev = v_new THEN
      RAISE EXCEPTION 'No changes to save.';
    END IF;

    UPDATE public.grn SET
      grn_date        = v_date,
      invoice_number  = v_new->'header'->>'invoice_number',
      invoice_date    = (v_new->'header'->>'invoice_date')::date,
      invoice_amount  = (v_new->'header'->>'invoice_amount')::numeric,
      vehicle_no      = v_new->'header'->>'vehicle_no',
      dc_number       = v_new->'header'->>'dc_number',
      destination     = v_new->'header'->>'destination',
      remarks         = v_new->'header'->>'remarks',
      received_qty    = v_qty,
      amendment_count = amendment_count + 1,
      updated_by      = p_user_id
    WHERE id = v_grn.id;

    -- Lines that are already used are never rewritten; an unused line is corrected in place.
    IF NOT v_used THEN
      UPDATE public.grn_line_items
         SET received_qty = v_qty,
             ordered_qty  = v_entry.qty,
             qc_required  = v_qc
       WHERE grn_id = v_grn.id;
      IF NOT FOUND THEN
        INSERT INTO public.grn_line_items
          (grn_id, item_code, item_name, uom, ordered_qty, received_qty, qc_required, inspection_status)
        VALUES
          (v_grn.id, v_jo.component_code, v_jo.component_name, v_jo.uom, v_entry.qty, v_qty, v_qc, 'Pending');
      END IF;
    END IF;

    INSERT INTO public.grn_amendments
      (grn_id, grn_number, amendment_no, reason, previous_details, amended_details, amended_by, amended_by_name)
    VALUES
      (v_grn.id, v_grn.grn_number, v_grn.amendment_count + 1, btrim(p_reason), v_prev, v_new, p_user_id, p_user_name);

    RETURN v_grn.id;
  END IF;

  -- ── Draft / Create ───────────────────────────────────────────────────────
  IF p_grn_id IS NULL THEN
    INSERT INTO public.grn (
      grn_number, grn_date, status, source_type, source_id, source_reference_no, source_sending_id, rework_reference,
      work_order_id, wo_number,
      component_code, component_name, uom, po_jo_qty, received_qty,
      supplier_code, supplier_name,
      vehicle_no, dc_number, invoice_number, invoice_date, invoice_amount,
      destination, remarks,
      request_key, received_by, received_by_name, created_by, updated_by
    ) VALUES (
      '', v_date,
      CASE WHEN p_action = 'create' THEN 'Created' ELSE 'Draft' END,
      'JO', v_jo.id, v_jo.jo_number, v_entry.id, NULL,
      v_entry.work_order_id, v_wo_no,
      v_jo.component_code, v_jo.component_name, v_jo.uom, v_entry.qty, v_qty,
      NULLIF(v_jo.vendor_code, ''), NULLIF(v_jo.vendor_name, ''),
      NULLIF(btrim(p_header->>'vehicle_no'), ''), NULLIF(btrim(p_header->>'dc_number'), ''),
      NULLIF(btrim(p_header->>'invoice_number'), ''),
      NULLIF(p_header->>'invoice_date', '')::date,
      NULLIF(p_header->>'invoice_amount', '')::numeric,
      COALESCE(NULLIF(p_header->>'destination', ''), 'Stores'), NULLIF(p_header->>'remarks', ''),
      CASE WHEN p_action = 'create' THEN p_request_key END,
      CASE WHEN p_action = 'create' THEN p_user_id END,
      CASE WHEN p_action = 'create' THEN p_user_name END,
      p_user_id, p_user_id
    ) RETURNING id INTO v_id;
  ELSE
    v_id := p_grn_id;
    UPDATE public.grn SET
      grn_date       = v_date,
      status         = CASE WHEN p_action = 'create' THEN 'Created' ELSE 'Draft' END,
      received_qty   = v_qty,
      po_jo_qty      = v_entry.qty,
      vehicle_no     = NULLIF(btrim(p_header->>'vehicle_no'), ''),
      dc_number      = NULLIF(btrim(p_header->>'dc_number'), ''),
      invoice_number = NULLIF(btrim(p_header->>'invoice_number'), ''),
      invoice_date   = NULLIF(p_header->>'invoice_date', '')::date,
      invoice_amount = NULLIF(p_header->>'invoice_amount', '')::numeric,
      destination    = COALESCE(NULLIF(p_header->>'destination', ''), 'Stores'),
      remarks        = NULLIF(p_header->>'remarks', ''),
      request_key      = CASE WHEN p_action = 'create' THEN p_request_key ELSE request_key END,
      received_by      = CASE WHEN p_action = 'create' THEN p_user_id ELSE received_by END,
      received_by_name = CASE WHEN p_action = 'create' THEN p_user_name ELSE received_by_name END,
      updated_by     = p_user_id
    WHERE id = v_id;
    DELETE FROM public.grn_line_items WHERE grn_id = v_id;
  END IF;

  IF v_qty > 0 THEN
    INSERT INTO public.grn_line_items
      (grn_id, item_code, item_name, uom, ordered_qty, received_qty, qc_required, inspection_status)
    VALUES
      (v_id, v_jo.component_code, v_jo.component_name, v_jo.uom, v_entry.qty, v_qty, v_qc, 'Pending');
  END IF;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.grn_save_jo_receipt(text, uuid, uuid, jsonb, jsonb, uuid, text, text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.grn_save_jo_receipt(text, uuid, uuid, jsonb, jsonb, uuid, text, text, text, integer) TO service_role;

-- 4. Receive into Stock (script 165 + Job Order source guard and Stock History remark) ---------------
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
  v_grn         public.grn%ROWTYPE;
  v_line        public.grn_line_items%ROWTYPE;
  v_dest        text;
  v_ready       numeric;
  v_exp         numeric;
  v_inv_id      uuid;
  v_inv_nm      text;
  v_before      numeric;
  v_after       numeric;
  v_txn_id      uuid;
  v_heat        text;
  v_trace       jsonb;
  v_jo_no       text;
  v_rw_ref      text;
  v_src_tag     text;
  v_added       jsonb := '[]'::jsonb;
  v_any         boolean := false;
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

  IF v_grn.source_type = 'JO' THEN
    v_trace := public.grn_jo_trace(v_grn.id);
    IF coalesce((v_trace->>'resolved')::boolean, false) IS NOT TRUE THEN
      RAISE EXCEPTION 'The source of this Job Order return could not be fully resolved, so nothing was added to stock.';
    END IF;
    IF public.grn_jo_is_intermediate(v_grn.id) THEN
      RAISE EXCEPTION 'This return is the output of an intermediate operation. It goes to the next process, not to Stores.';
    END IF;
    SELECT j.jo_number INTO v_jo_no FROM public.job_orders j WHERE j.id = v_grn.source_id;
    v_rw_ref := NULLIF(btrim(coalesce(v_grn.rework_reference, '')), '');
    v_src_tag := ' (JO ' || coalesce(v_jo_no, v_grn.source_reference_no, '') ||
                 CASE WHEN v_rw_ref IS NOT NULL THEN ', RW ' || v_rw_ref ELSE '' END || ')';
  ELSE
    v_src_tag := CASE WHEN v_grn.source_reference_no IS NOT NULL THEN ' (PO ' || v_grn.source_reference_no || ')' ELSE '' END;
  END IF;

  v_dest := coalesce(nullif(btrim(p_destination), ''), 'Stores');

  FOR v_line IN
    SELECT * FROM public.grn_line_items WHERE grn_id = p_grn_id ORDER BY lower(btrim(item_code)), id
  LOOP
    -- Raw material heats are received one by one from Stores -> Raw Material Receiving, never from here.
    IF EXISTS (SELECT 1 FROM public.grn_line_heat_sources hs WHERE hs.grn_line_item_id = v_line.id) THEN
      CONTINUE;
    END IF;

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
        v_src_tag ||
        CASE WHEN p_user_name IS NOT NULL THEN ' by ' || p_user_name ELSE '' END,
      CURRENT_DATE, p_user_id,
      v_line.id
    ) RETURNING id INTO v_txn_id;

    v_heat := nullif(btrim(v_line.heat_no), '');

    INSERT INTO public.inventory_stock_sources (
      inventory_item_id, item_code, stores_transaction_id, grn_id, grn_number, grn_line_item_id,
      receipt_date, supplier_code, supplier_name, testing_entry_id, heat_no, heat_source,
      posted_qty, uom, store_location, posted_by, posted_by_name
    ) VALUES (
      v_inv_id, v_line.item_code, v_txn_id, v_grn.id, v_grn.grn_number, v_line.id,
      v_grn.grn_date, v_grn.supplier_code, v_grn.supplier_name, NULL, v_heat,
      CASE WHEN v_heat IS NOT NULL THEN 'GRN line' END,
      v_ready, v_line.uom, v_dest, p_user_id, p_user_name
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

-- 5. Refresh the derived Ready for Stores flag of created Job Order GRNs ------------------------------------
SELECT public.grn_refresh_ready_flag(g.id)
  FROM public.grn g
 WHERE g.source_type = 'JO' AND g.status <> 'Draft';
