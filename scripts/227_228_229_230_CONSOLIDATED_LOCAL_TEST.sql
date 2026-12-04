-- Vithram ERP consolidated LOCAL TEST migration 227+228+229+230.
-- Requires earlier migrations through 226 (including 187/188, 214/216, 219, 223, 225).
-- Execute ONCE in a BACKED-UP TEST database only if 227 and 228 have NOT been applied separately.
-- If an earlier 227-229 SQL was already run, do NOT re-run this. Apply only the missing standalone migrations.
-- All DDL is in one transaction; a failure rolls back the complete migration.
BEGIN;

-- 227: Enable exact Job Order rework-return GRNs. LOCAL TEST FIRST.
-- Intended to run AFTER scripts 184, 185, 187 and 188 on the *local/test* Supabase project.
-- Replaces ONLY two database functions; no business row updates, no stock posting,
-- no raw material issuing, and no historic GRN rewriting.
-- Apply the accompanying TypeScript fix before attempting to create rework GRNs.
-- The SQL function itself is an atomic transaction and locks the exact sending row.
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


-- 228: GRN Invoice Number duplicates + authoritative IST QC rejection date.
-- Run AFTER scripts 194 and 227 in the LOCAL/TEST Supabase only. Do not run in production before UAT.
-- Applies to PO, original JO, and /RW rework GRNs, regardless of partial deliveries.
-- All changes wrapped in one transaction. No GRN, receipt balances, stock or historical sent dates are altered.
DO $preflight$
BEGIN
  IF to_regclass('public.grn') IS NULL OR to_regclass('public.grn_qc_audit') IS NULL
    OR to_regclass('public.jo_debit_note_followups') IS NULL THEN
    RAISE EXCEPTION '228 prerequisites missing: GRN, QC audit or Debit Note follow-ups.';
  END IF;
  IF to_regprocedure('public.jo_debit_followup_mark_sent(uuid,date,uuid,text)') IS NULL THEN
    RAISE EXCEPTION 'Apply 194 Debit Note actions before 228.';
  END IF;
END;
$preflight$;

-- Normalized invoice + vendor indexes support lookups; unique enforcement is in a
-- trigger because historical duplicates may exist and vendor identity can be code OR name.
CREATE INDEX IF NOT EXISTS idx_grn_invoice_check_228
ON public.grn (lower(btrim(invoice_number)))
WHERE status <> 'Draft' AND invoice_number IS NOT NULL;

CREATE OR REPLACE FUNCTION public.grn_invoice_duplicate_guard_228() RETURNS trigger
LANGUAGE plpgsql AS $body$
DECLARE
  v_invoice text;
  v_code text;
  v_name text;
  v_conflict text;
BEGIN
  IF NEW.status = 'Draft' OR NEW.status = 'Cancelled' THEN
    RETURN NEW;
  END IF;
  v_invoice := lower(btrim(coalesce(NEW.invoice_number,'')));
  IF v_invoice = '' THEN RETURN NEW; END IF;
  v_code := lower(btrim(coalesce(NEW.supplier_code,'')));
  v_name := lower(regexp_replace(btrim(coalesce(NEW.supplier_name,'')), '[[:space:]]+', ' ', 'g'));
  IF v_code = '' AND v_name = '' THEN
    RAISE EXCEPTION 'Invoice Number validation requires a saved Supplier / Vendor identity.';
  END IF;

  -- On an amendment of unrelated fields or one that keeps the original invoice
  -- and vendor unchanged, do not reject historical duplicates or self-matches.
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status NOT IN ('Draft', 'Cancelled')
      AND lower(btrim(coalesce(OLD.invoice_number,''))) = v_invoice
      AND lower(btrim(coalesce(OLD.supplier_code,''))) = v_code
      AND lower(regexp_replace(btrim(coalesce(OLD.supplier_name,'')), '[[:space:]]+', ' ', 'g')) = v_name THEN
      RETURN NEW;
    END IF;
  END IF;

  -- Serialise competing saves even when they target different PO/JO rows.
  -- Lock by invoice alone (superset of supplier+invoice) prevents concurrent duplicates.
  PERFORM pg_advisory_xact_lock(hashtextextended('grn-invoice-228:' || v_invoice, 0));
  SELECT coalesce(nullif(g.grn_number,''), g.id::text)
    INTO v_conflict
    FROM public.grn g
   WHERE g.id IS DISTINCT FROM NEW.id
     AND g.status <> 'Draft'
     AND g.status <> 'Cancelled'
     AND lower(btrim(coalesce(g.invoice_number,''))) = v_invoice
     AND (
       (v_code <> '' AND lower(btrim(coalesce(g.supplier_code,''))) = v_code)
       OR (v_name <> '' AND lower(regexp_replace(btrim(coalesce(g.supplier_name,'')), '[[:space:]]+', ' ', 'g')) = v_name)
     )
   ORDER BY g.created_at ASC, g.id
   LIMIT 1;
  IF v_conflict IS NOT NULL THEN
    RAISE EXCEPTION 'Duplicate Invoice Number: "%" already belongs to GRN % for the same Supplier / Vendor. Nothing was saved.', NEW.invoice_number, v_conflict
      USING ERRCODE = '23505', COLUMN = 'invoice_number', CONSTRAINT = 'grn_supplier_invoice_duplicate_228';
  END IF;
  RETURN NEW;
END;
$body$;

DROP TRIGGER IF EXISTS trg_grn_invoice_duplicate_228 ON public.grn;
CREATE TRIGGER trg_grn_invoice_duplicate_228
BEFORE INSERT OR UPDATE OF status, invoice_number, supplier_code, supplier_name
ON public.grn FOR EACH ROW EXECUTE FUNCTION public.grn_invoice_duplicate_guard_228();

-- Event time of the FIRST saved QC result that recorded non-reusable rejection
-- for this exact GRN line. GRN Date / Invoice Date / JO Date / server-local date
-- are NEVER used as substitutes. A QC correction without new rejection preserves
-- the original saved rejection event's date.
CREATE OR REPLACE FUNCTION public.jo_debit_qc_rejection_ist_date_228(p_grn_line_id uuid)
RETURNS date LANGUAGE sql STABLE AS $body$
  SELECT (a.saved_at AT TIME ZONE 'Asia/Kolkata')::date
    FROM public.grn_qc_audit a
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(a.changes) = 'array' THEN a.changes ELSE '[]'::jsonb END
    ) change
   WHERE change->>'line_id' = p_grn_line_id::text
     AND (CASE WHEN jsonb_typeof(change->'non_reusable_qty') = 'number'
               THEN (change->>'non_reusable_qty')::numeric ELSE 0 END) > 0
   ORDER BY a.saved_at ASC, a.id
   LIMIT 1;
$body$;

-- Correct previously derived display dates WHERE the saved QC event exists.
-- Entries without auditable rejection timestamps show NULL rather than a false date.
UPDATE public.jo_debit_note_followups f
   SET qc_rejection_date = public.jo_debit_qc_rejection_ist_date_228(f.grn_line_id)
 WHERE qc_rejection_date IS DISTINCT FROM public.jo_debit_qc_rejection_ist_date_228(f.grn_line_id);

-- Guarantee every subsequent QC-sync update and Mark Sent uses this same source.
CREATE OR REPLACE FUNCTION public.jo_debit_qc_date_guard_228() RETURNS trigger
LANGUAGE plpgsql AS $body$
DECLARE
  v_date date;
  v_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  v_date := public.jo_debit_qc_rejection_ist_date_228(NEW.grn_line_id);
  NEW.qc_rejection_date := v_date;
  -- Enforce only when marking sent or correcting Sent Date. Do not prevent
  -- unrelated edits to historically Sent entries whose legacy dates were inconsistent.
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'Debit Note Sent' AND NEW.sent_date IS NULL THEN
      RETURN NEW;
    END IF;
  ELSE
    IF NOT ((NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'Debit Note Sent')
            OR NEW.sent_date IS DISTINCT FROM OLD.sent_date) THEN
      RETURN NEW;
    END IF;
  END IF;
  IF NEW.status = 'Debit Note Sent' OR NEW.sent_date IS NOT NULL THEN
    IF v_date IS NULL THEN
      RAISE EXCEPTION 'Saved QC Rejection Date is unavailable. Verify the QC audit before marking the debit note sent.';
    END IF;
    IF NEW.sent_date IS NULL OR NEW.sent_date < v_date OR NEW.sent_date > v_today THEN
      RAISE EXCEPTION 'Sent Date must be from QC Rejection Date (%) through today (%) in IST, inclusive.',
        to_char(v_date,'DD Mon YYYY'), to_char(v_today,'DD Mon YYYY');
    END IF;
  END IF;
  RETURN NEW;
END;
$body$;

DROP TRIGGER IF EXISTS trg_jo_debit_qc_date_guard_228 ON public.jo_debit_note_followups;
CREATE TRIGGER trg_jo_debit_qc_date_guard_228
BEFORE INSERT OR UPDATE ON public.jo_debit_note_followups
FOR EACH ROW EXECUTE FUNCTION public.jo_debit_qc_date_guard_228();


-- Vithram 229: Customer Shortage UAT, apply AFTER 226 and 227+228 on backed-up TEST Supabase only.
-- No historical stock or reservation rows are backfilled or rewritten.
-- 1. Atomic multi-source reservation using existing per-source locks and validations.
CREATE OR REPLACE FUNCTION public.reserve_oc_component_sources_batch(
 p_confirmation_id uuid, p_bom_line_no text, p_allocations jsonb, p_actor uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE a record; v_results jsonb:='[]'::jsonb; n integer; v_count integer;
BEGIN
 IF p_actor IS NULL OR p_confirmation_id IS NULL OR nullif(btrim(p_bom_line_no),'') IS NULL
    OR p_allocations IS NULL OR jsonb_typeof(p_allocations)<>'array' OR jsonb_array_length(p_allocations)=0 THEN
   RAISE EXCEPTION 'An exact confirmed BOM component and posted source allocations are required.';
 END IF;
 SELECT count(*),count(DISTINCT (value->>'stock_source_id')) INTO n,v_count
 FROM jsonb_array_elements(p_allocations) e(value);
 IF n<>v_count THEN RAISE EXCEPTION 'A posted stock source can appear only once in a reservation.'; END IF;
 -- Stable source lock order; any failure rolls back every source reservation.
 FOR a IN SELECT (value->>'stock_source_id')::uuid AS source_id,
                 (value->>'qty')::numeric AS qty
          FROM jsonb_array_elements(p_allocations) e(value)
          ORDER BY (value->>'stock_source_id')::uuid
 LOOP
   IF a.source_id IS NULL OR a.qty IS NULL OR a.qty<=0 OR round(a.qty,3)<>a.qty THEN
      RAISE EXCEPTION 'Invalid posted source or reservation quantity.';
   END IF;
   v_results := v_results || jsonb_build_array(public.reserve_oc_component_source(
       p_confirmation_id,p_bom_line_no,a.source_id,a.qty,p_actor));
 END LOOP;
 RETURN jsonb_build_object('reservations',v_results,'saved',n);
END $$;
REVOKE ALL ON FUNCTION public.reserve_oc_component_sources_batch(uuid,text,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reserve_oc_component_sources_batch(uuid,text,jsonb,uuid) TO service_role;

-- 2. When an exact Customer Shortage PO GRN source is actually posted into Stores,
-- reserve its new free stock for that same shortage's confirmed OC component.
-- This fires after a real source INSERT inside the existing Receive into Stock transaction.
-- Rollback of the reservation rejects the whole posting; QC-only actions cannot fire this trigger.
CREATE OR REPLACE FUNCTION public.auto_reserve_customer_shortage_grn_source()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_claim record; v_need public.oc_customer_shortage_needs%ROWTYPE;
        v_conf public.oc_bom_line_confirmations%ROWTYPE;
        v_part jsonb; v_matches integer; v_required numeric; v_covered numeric;
        v_qty numeric; v_grn public.grn%ROWTYPE;
BEGIN
 IF NEW.grn_line_item_id IS NULL OR NEW.grn_id IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO v_grn FROM public.grn WHERE id=NEW.grn_id;
 IF NOT FOUND OR v_grn.source_type<>'PO' THEN RETURN NEW; END IF;
 SELECT cl.id,cl.shortage_need_id,cl.inventory_item_id,cl.po_id,cl.status
   INTO v_claim
 FROM public.grn_line_items li
 JOIN public.purchase_order_source_claims cl ON cl.id=li.po_source_claim_id
 WHERE li.id=NEW.grn_line_item_id AND li.grn_id=NEW.grn_id;
 IF NOT FOUND THEN RETURN NEW; END IF; -- non-customer-shortage or unrelated PO is untouched
 IF v_claim.shortage_need_id IS NULL THEN RETURN NEW; END IF;
 IF v_claim.po_id<>v_grn.source_id OR v_claim.inventory_item_id<>NEW.inventory_item_id THEN
   RAISE EXCEPTION 'GRN source does not match its exact Customer Shortage PO claim; stock was not posted.';
 END IF;
 IF v_claim.status<>'Released' THEN
   RAISE EXCEPTION 'Customer Shortage source claim is no longer released; no receipt posted.';
 END IF;
 SELECT * INTO v_need FROM public.oc_customer_shortage_needs WHERE id=v_claim.shortage_need_id;
 IF NOT FOUND OR v_need.inventory_item_id<>NEW.inventory_item_id OR v_need.planning_confirmed IS NOT TRUE THEN
   RAISE EXCEPTION 'Customer Shortage linked to receipt is missing or inconsistent; no receipt posted.';
 END IF;
 SELECT * INTO v_conf FROM public.oc_bom_line_confirmations WHERE id=v_need.confirmation_id FOR UPDATE;
 IF NOT FOUND OR v_conf.order_id<>v_need.order_id THEN
   RAISE EXCEPTION 'Saved BOM confirmation for purchased shortage could not be resolved.';
 END IF;
 SELECT count(*),(jsonb_agg(value)->0) INTO v_matches,v_part
 FROM jsonb_array_elements(v_conf.component_snapshot) x(value)
 WHERE coalesce(value->>'pos_no',value->>'line_no',value->>'bom_line_no','')=v_need.bom_line_no;
 IF v_matches<>1 OR (v_part->>'item_id')::uuid<>NEW.inventory_item_id THEN
   RAISE EXCEPTION 'Posted GRN does not match the exact saved OC Product Line and BOM Line.';
 END IF;
 v_required:=(v_part->>'qty')::numeric*v_conf.order_qty;
 SELECT coalesce(sum(reserved_qty),0) INTO v_covered FROM public.oc_component_source_reservations
 WHERE confirmation_id=v_conf.id AND bom_line_no=v_need.bom_line_no;
 v_qty:=least(NEW.posted_qty,greatest(0,v_required-v_covered));
 IF v_qty>0 THEN
   PERFORM public.reserve_oc_component_source(v_conf.id,v_need.bom_line_no,NEW.id,v_qty,NEW.posted_by);
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_auto_reserve_customer_shortage_grn_source ON public.inventory_stock_sources;
CREATE TRIGGER trg_auto_reserve_customer_shortage_grn_source
 AFTER INSERT ON public.inventory_stock_sources
 FOR EACH ROW EXECUTE FUNCTION public.auto_reserve_customer_shortage_grn_source();

-- 230: Assembly issue correction, reduction-only, exact original sources.
CREATE OR REPLACE FUNCTION public.correct_oc_assembly_source_issue(
 p_source_issue_id uuid,p_sources jsonb,p_reason text,p_request_key uuid,p_actor uuid,p_expected_version integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
 original public.oc_assembly_source_issues%ROWTYPE;
 asm public.assembly_orders%ROWTYPE;
 itm public.inventory_items%ROWTYPE;
 conf public.oc_bom_line_confirmations%ROWTYPE;
 unit public.oc_bom_unit_assemblies%ROWTYPE;
 old_sources jsonb; new_sources jsonb;
 old_qty numeric:=0; new_qty numeric:=0; other_unit_qty numeric:=0; unit_required numeric;
 line jsonb; r record; res public.oc_component_source_reservations%ROWTYPE;
 balance numeric; old_part numeric; new_part numeric; existing_total numeric;
 request_exists boolean;
BEGIN
 IF p_actor IS NULL OR p_request_key IS NULL OR p_expected_version IS NULL THEN RAISE EXCEPTION 'Authenticated correction with a unique request key and current version required.'; END IF;
 IF nullif(trim(coalesce(p_reason,'')),'') IS NULL THEN RAISE EXCEPTION 'Reason is required for Issue correction.'; END IF;
 IF p_sources IS NULL OR jsonb_typeof(p_sources)<>'array' THEN RAISE EXCEPTION 'Choose corrected actual sources; an empty list means zero handed over.'; END IF;
 IF EXISTS(SELECT 1 FROM public.oc_assembly_issue_corrections WHERE request_key=p_request_key) THEN
   RETURN jsonb_build_object('already_posted',true,'request_key',p_request_key);
 END IF;
 SELECT * INTO original FROM public.oc_assembly_source_issues WHERE id=p_source_issue_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Original source-verified Assembly issue does not exist.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext(original.assembly_order_id::text));
 -- Recheck after acquiring unit lock, not against the browser's stale view.
 SELECT * INTO original FROM public.oc_assembly_source_issues WHERE id=p_source_issue_id FOR UPDATE;
 IF original.correction_version<>p_expected_version THEN RAISE EXCEPTION 'Issue was changed by another user. Refresh its history before correcting.'; END IF;
 SELECT * INTO asm FROM public.assembly_orders WHERE id=original.assembly_order_id FOR UPDATE;
 IF NOT FOUND OR asm.status IN ('Completed','Cancelled','Canceled','Rejected') THEN RAISE EXCEPTION 'A completed/cancelled unit cannot be corrected.'; END IF;
 SELECT * INTO unit FROM public.oc_bom_unit_assemblies WHERE assembly_order_id=asm.id;
 IF NOT FOUND OR unit.confirmation_id<>original.confirmation_id THEN RAISE EXCEPTION 'This issue has no matching saved one-unit OC source.'; END IF;
 SELECT * INTO itm FROM public.inventory_items WHERE id=original.inventory_item_id FOR UPDATE;
 SELECT * INTO conf FROM public.oc_bom_line_confirmations WHERE id=original.confirmation_id;
 SELECT value INTO line FROM jsonb_array_elements(conf.component_snapshot) x(value)
  WHERE coalesce(value->>'pos_no',value->>'line_no',value->>'bom_line_no')=original.bom_line_no;
 IF line IS NULL OR (line->>'item_id')::uuid<>itm.id THEN RAISE EXCEPTION 'Saved BOM row no longer matches source issue.'; END IF;
 IF lower(trim(coalesce(line->>'uom','')))<>lower(trim(coalesce((SELECT abbreviation FROM public.inventory_uoms WHERE id=itm.uom_id),''))) THEN
   RAISE EXCEPTION 'BOM/Item UOM mismatch; correction cannot post.';
 END IF;
 unit_required:=(line->>'qty')::numeric;
 SELECT coalesce(jsonb_agg(jsonb_build_object('reservation_id',e.reservation_id,'qty',e.quantity) ORDER BY e.reservation_id),'[]'::jsonb),coalesce(sum(e.quantity),0)
 INTO old_sources,old_qty FROM public.oc_assembly_effective_sources e WHERE e.source_issue_id=original.id;
 SELECT coalesce(sum(e.quantity),0) INTO other_unit_qty FROM public.oc_assembly_effective_sources e
 JOIN public.oc_assembly_source_issues s ON s.id=e.source_issue_id
 WHERE s.assembly_order_id=asm.id AND s.inventory_item_id=itm.id AND s.id<>original.id;
 SELECT count(*) INTO existing_total FROM jsonb_array_elements(p_sources);
 IF existing_total<>(SELECT count(DISTINCT value->>'reservation_id') FROM jsonb_array_elements(p_sources) x(value)) THEN
  RAISE EXCEPTION 'One quantity per corrected reserved stock source is allowed.';
 END IF;
 -- Reduction only: returned material goes back to the SAME original stock sources.
 -- A new source or increased amount is never a correction; use Issue to Assembly later.
 IF EXISTS (
   SELECT 1 FROM jsonb_array_elements(p_sources) x(value)
   LEFT JOIN public.oc_assembly_effective_sources e
     ON e.source_issue_id=original.id AND e.reservation_id=(value->>'reservation_id')::uuid
   WHERE e.reservation_id IS NULL OR (value->>'qty')::numeric>e.quantity
      OR (value->>'qty')::numeric<0
 ) THEN RAISE EXCEPTION 'Correction is reduction-only against the original issue source. Use a new Issue to Assembly for further handover.'; END IF;
 SELECT coalesce(sum((value->>'qty')::numeric),0) INTO new_qty FROM jsonb_array_elements(p_sources) x(value);
 IF new_qty>=old_qty THEN RAISE EXCEPTION 'Correction must reduce the original effective issued quantity.'; END IF;
 IF new_qty<0 OR new_qty<>round(new_qty,3) OR other_unit_qty+new_qty>unit_required THEN
   RAISE EXCEPTION 'Corrected issue exceeds the one-unit component requirement or UOM precision.';
 END IF;
 -- Lock every affected reservation in stable order to serialize source swaps safely.
 FOR r IN SELECT id FROM public.oc_component_source_reservations
     WHERE id IN (SELECT reservation_id FROM public.oc_assembly_effective_sources e WHERE e.source_issue_id=original.id)
        OR id IN (SELECT (value->>'reservation_id')::uuid FROM jsonb_array_elements(p_sources) x(value))
     ORDER BY id FOR UPDATE
 LOOP
   SELECT * INTO res FROM public.oc_component_source_reservations WHERE id=r.id;
   IF res.confirmation_id<>original.confirmation_id OR res.bom_line_no<>original.bom_line_no OR res.inventory_item_id<>itm.id THEN
     RAISE EXCEPTION 'A selected stock source belongs to a different OC/BOM component.';
   END IF;
   SELECT coalesce(sum(e.quantity),0) INTO old_part FROM public.oc_assembly_effective_sources e
     WHERE e.source_issue_id=original.id AND e.reservation_id=res.id;
   SELECT coalesce(sum((value->>'qty')::numeric),0) INTO new_part FROM jsonb_array_elements(p_sources) x(value)
     WHERE (value->>'reservation_id')::uuid=res.id;
   IF new_part<0 OR new_part<>round(new_part,3) OR res.issued_qty-old_part+new_part<0
      OR res.issued_qty-old_part+new_part>res.reserved_qty THEN
       RAISE EXCEPTION 'Insufficient unused reservation for selected stock source.';
   END IF;
   SELECT b.eff_current_qty - coalesce((SELECT sum(x.issued_qty) FROM public.oc_component_source_reservations x
     WHERE x.stock_source_id=res.stock_source_id),0) +old_part-new_part
   INTO balance FROM public.inventory_stock_source_balances b WHERE b.id=res.stock_source_id;
   IF balance IS NULL OR balance<0 THEN RAISE EXCEPTION 'Selected receipt source cannot cover corrected issue; stock has changed.'; END IF;
   UPDATE public.oc_component_source_reservations SET issued_qty=issued_qty-old_part+new_part WHERE id=res.id;
 END LOOP;
 IF (SELECT count(*) FROM jsonb_array_elements(p_sources))<>(SELECT count(*) FROM jsonb_array_elements(p_sources) x(value)
    JOIN public.oc_component_source_reservations rr ON rr.id=(value->>'reservation_id')::uuid) THEN
    RAISE EXCEPTION 'A corrected stock source was not found.';
 END IF;
 IF itm.current_stock+old_qty-new_qty<0 OR itm.reserved_stock+old_qty-new_qty<0 THEN
   RAISE EXCEPTION 'Corrected issue is inconsistent with Item stock balances.';
 END IF;
 DELETE FROM public.oc_assembly_effective_sources e WHERE e.source_issue_id=original.id;
 INSERT INTO public.oc_assembly_effective_sources(source_issue_id,reservation_id,quantity)
 SELECT original.id,(value->>'reservation_id')::uuid,(value->>'qty')::numeric FROM jsonb_array_elements(p_sources) x(value)
 WHERE (value->>'qty')::numeric>0;
 UPDATE public.inventory_items SET current_stock=current_stock+old_qty-new_qty,
   reserved_stock=reserved_stock+old_qty-new_qty,
   available_stock=itm.current_stock-itm.reserved_stock WHERE id=itm.id;
 UPDATE public.oc_assembly_source_issues SET correction_version=correction_version+1 WHERE id=original.id;
 SELECT coalesce(jsonb_agg(jsonb_build_object('reservation_id',e.reservation_id,'qty',e.quantity) ORDER BY e.reservation_id),'[]'::jsonb)
 INTO new_sources FROM public.oc_assembly_effective_sources e WHERE e.source_issue_id=original.id;
 INSERT INTO public.oc_assembly_issue_corrections(request_key,source_issue_id,previous_version,old_sources,new_sources,
   reason,actor_id,current_stock_delta,reserved_stock_delta)
 VALUES(p_request_key,original.id,p_expected_version,old_sources,new_sources,trim(p_reason),p_actor,old_qty-new_qty,old_qty-new_qty);
 INSERT INTO public.oc_assembly_stock_events(inventory_item_id,event_type,confirmation_id,bom_line_no,assembly_order_id,source_issue_id,
   current_delta,reserved_delta,available_delta,source_details,actor_id)
 VALUES(itm.id,'Correct Assembly Issue',original.confirmation_id,original.bom_line_no,original.assembly_order_id,original.id,
   old_qty-new_qty,old_qty-new_qty,0,jsonb_build_object('old',old_sources,'new',new_sources,'reason',trim(p_reason)),p_actor);
 RETURN jsonb_build_object('already_posted',false,'original_issue_id',original.id,'old_quantity',old_qty,'new_quantity',new_qty,
 'version',p_expected_version+1);
END $$;
REVOKE ALL ON FUNCTION public.correct_oc_assembly_source_issue(uuid,jsonb,text,uuid,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.correct_oc_assembly_source_issue(uuid,jsonb,text,uuid,uuid,integer) TO service_role;

COMMIT;

-- READ-ONLY CHECK: investigate any historical conflicting invoices (migration does not delete/change them).
SELECT a.grn_number AS first_grn, b.grn_number AS second_grn,
       a.supplier_name AS supplier_a, b.supplier_name AS supplier_b, a.invoice_number
  FROM public.grn a JOIN public.grn b ON a.id < b.id
 WHERE a.status NOT IN ('Draft','Cancelled') AND b.status NOT IN ('Draft','Cancelled')
   AND lower(btrim(coalesce(a.invoice_number,''))) = lower(btrim(coalesce(b.invoice_number,'')))
   AND nullif(btrim(coalesce(a.invoice_number,'')),'') IS NOT NULL
   AND ((nullif(btrim(coalesce(a.supplier_code,'')),'') IS NOT NULL AND lower(btrim(a.supplier_code))=lower(btrim(b.supplier_code)))
      OR (nullif(btrim(coalesce(a.supplier_name,'')),'') IS NOT NULL AND lower(btrim(a.supplier_name))=lower(btrim(b.supplier_name))))
 LIMIT 100;
