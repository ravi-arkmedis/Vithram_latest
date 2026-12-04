-- 227: Enable exact Job Order rework-return GRNs. LOCAL TEST FIRST.
-- Intended to run AFTER scripts 184, 185, 187 and 188 on the *local/test* Supabase project.
-- Replaces ONLY two database functions; no business row updates, no stock posting,
-- no raw material issuing, and no historic GRN rewriting.
-- Apply the accompanying TypeScript fix before attempting to create rework GRNs.
-- The SQL function itself is an atomic transaction and locks the exact sending row.
BEGIN;

-- Fail closed unless the expected tables and evolved 187 function are present.
DO $preflight$
DECLARE v_def text;
BEGIN
  IF to_regclass('public.job_order_rework_sendings') IS NULL
     OR to_regclass('public.job_order_rework_sources') IS NULL THEN
    RAISE EXCEPTION 'Missing script 188 rework sending tables. Aborting migration.';
  END IF;
  IF to_regprocedure('public.grn_save_jo_receipt(text,uuid,uuid,jsonb,jsonb,uuid,text,text,text,integer)') IS NULL THEN
    RAISE EXCEPTION 'Missing script 187 GRN save function. Aborting migration.';
  END IF;
  SELECT pg_get_functiondef('public.grn_save_jo_receipt(text,uuid,uuid,jsonb,jsonb,uuid,text,text,text,integer)'::regprocedure) INTO v_def;
  IF position('grn_jo_receipt_use' IN v_def) = 0 THEN
    RAISE EXCEPTION 'Unexpected GRN save function version. Inspect current database function before applying 227.';
  END IF;
END;
$preflight$;

CREATE OR REPLACE FUNCTION public.grn_sending_returned_qty(p_sending_id uuid, p_exclude_grn uuid DEFAULT NULL)
RETURNS numeric
LANGUAGE sql
STABLE
AS $$
  SELECT coalesce(sum(
           CASE WHEN EXISTS (SELECT 1 FROM public.grn_line_items li WHERE li.grn_id = g.id)
                THEN (SELECT coalesce(sum(li.received_qty), 0) FROM public.grn_line_items li WHERE li.grn_id = g.id)
                ELSE coalesce(g.received_qty, 0)
           END), 0)
    FROM public.grn g
   WHERE g.source_type = 'JO'
     AND g.status <> 'Draft'
     AND g.id IS DISTINCT FROM p_exclude_grn
     AND (
           g.source_sending_id = p_sending_id
        OR (EXISTS (SELECT 1 FROM public.job_order_send_entries e WHERE e.id = p_sending_id AND e.job_order_id = g.source_id)
            AND g.source_sending_id IS NULL
            AND nullif(btrim(coalesce(g.rework_reference, '')), '') IS NULL)
         );
$$;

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
  v_rw         public.job_order_rework_sendings%ROWTYPE;
  v_is_rw      boolean := false;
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

  -- One exact sending; lock the row BEFORE checking the outstanding balance.
  -- For /RW returns, carry only trusted fields from the recorded sending, never client-provided JO/WO/vendor.
  SELECT * INTO v_entry FROM public.job_order_send_entries WHERE id = p_sending_id FOR UPDATE;
  IF NOT FOUND THEN
    SELECT * INTO v_rw FROM public.job_order_rework_sendings WHERE id = p_sending_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The selected sending was not found. Nothing was saved.';
    END IF;
    v_is_rw := true;
    v_entry.id := v_rw.id;
    v_entry.job_order_id := v_rw.job_order_id;
    v_entry.work_order_id := v_rw.work_order_id;
    v_entry.work_order_operation_id := v_rw.work_order_operation_id;
    v_entry.vendor_id := v_rw.vendor_id;
    v_entry.qty := v_rw.sent_qty;
    v_entry.status := v_rw.status;
  END IF;

  -- Retry / double click of "Create GRN": return the receipt that already exists.
  IF p_action = 'create' AND p_request_key IS NOT NULL THEN
    SELECT id INTO v_id FROM public.grn WHERE request_key = p_request_key;
    IF FOUND THEN
      -- Do not let a reused request key return an unrelated GRN.
      IF NOT EXISTS (SELECT 1 FROM public.grn g
                     WHERE g.id = v_id AND g.source_type = 'JO'
                       AND g.source_sending_id = p_sending_id) THEN
        RAISE EXCEPTION 'Request key already belongs to a different receipt. Nothing was saved.';
      END IF;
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
  IF v_is_rw THEN
    IF v_rw.rework_reference IS NULL OR btrim(v_rw.rework_reference) = '' THEN
      RAISE EXCEPTION 'The rework sending has no saved reference. Nothing was saved.';
    END IF;
    IF lower(btrim(coalesce(v_rw.component_code, ''))) IS DISTINCT FROM lower(btrim(v_jo.component_code))
       OR btrim(coalesce(v_rw.uom, '')) IS DISTINCT FROM btrim(coalesce(v_jo.uom, '')) THEN
      RAISE EXCEPTION 'The rework sending component or UOM does not match its original Job Order. Nothing was saved.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.job_order_rework_sources src
                    WHERE src.rework_sending_id = v_rw.id) THEN
      RAISE EXCEPTION 'The rework sending has no recorded rejected-piece sources. Nothing was saved.';
    END IF;
  END IF;

  -- GRN Date = actual physical-return date: not in the future, not before the Sent Date of THIS sending.
  v_date := NULLIF(p_header->>'grn_date', '')::date;
  IF v_date IS NULL THEN
    RAISE EXCEPTION 'GRN Date is required.';
  END IF;
  v_sent := CASE WHEN v_is_rw THEN v_rw.sent_date ELSE (v_entry.sent_at AT TIME ZONE 'Asia/Kolkata')::date END;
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
      'JO', v_jo.id, v_jo.jo_number, v_entry.id, CASE WHEN v_is_rw THEN v_rw.rework_reference ELSE NULL END,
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

COMMIT;
