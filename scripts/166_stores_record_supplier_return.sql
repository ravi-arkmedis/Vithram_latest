-- 166: Stores -> Raw Material Receiving -> Record Supplier Return for ONE Rejected heat.
-- Run manually in the Supabase SQL editor. Safe to re-run. Run AFTER 158, 159, 162, 163, 164 and 165.
--
-- What this adds / changes:
--   1. stores_supplier_returns                 ONE row per heat (UNIQUE heat_source_id) holding the actual full physical supplier return:
--                                               source links (GRN, GRN line, testing record, Supplier, Item, Heat), the rejection reason as
--                                               it was when returned, Returned Qty / UOM (copied from the saved heat, never typed),
--                                               Return Date, Return Document Reference, optional attachment, and the actual
--                                               Recorded At / Recorded By. It is its own record: it is NOT an inventory receipt or
--                                               deduction, so Current / Reserved / Available Stock and Stock History are untouched.
--   2. rmt_heat_supplier_returned()            replaced: now reports true once a return row exists for the heat (script 164 had a stub
--                                               that always returned false). Script 164 already uses it to lock Raw Material Testing
--                                               -> Correct Entry after a physical return.
--   3. stores_record_supplier_return()         ONE locked transaction that rechecks the saved heat, the current effective Rejected decision,
--                                               the GRN, quantity / UOM, Return Date, document reference and any earlier stock receipt or
--                                               return, then saves the return. A repeated / concurrent submission returns the saved result
--                                               with already_returned = true and never creates a second return.
--   4. rmt_correct_decision()                  re-created IDENTICAL to script 163 plus one extra guard: a decision cannot be withdrawn once
--                                               the heat has been physically returned (the check script 163 reserved for this hook).
--   5. Private storage bucket stores-supplier-returns (20 MB per file, same limit as the other attachment buckets).
--
-- Not changed: Reserved Stock rules, Work Order handover / return functions, opening stock, stock correction, GRN QC, GRN
-- receiving, Receive into Stock (script 165), ordinary purchased-component and Job Order receiving / returns. No debit note,
-- refund, replacement receipt or fresh approval is created.

-- 1. Supplier return record ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.stores_supplier_returns (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  heat_source_id      uuid NOT NULL UNIQUE REFERENCES public.grn_line_heat_sources(id),
  grn_id              uuid,
  grn_number          text,
  grn_line_item_id    uuid,
  testing_entry_id    uuid,
  supplier_code       text,
  supplier_name       text,
  item_code           text,
  item_name           text,
  heat_no             text,
  rejection_reason    text,
  rejected_at         timestamptz,
  returned_qty        numeric NOT NULL CHECK (returned_qty > 0),
  uom                 text NOT NULL,
  return_date         date NOT NULL,
  document_reference  text NOT NULL CHECK (btrim(document_reference) <> '' AND length(document_reference) <= 200),
  file_path           text,
  file_name           text,
  file_size           bigint,
  file_type           text,
  recorded_by         uuid,
  recorded_by_name    text,
  recorded_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS stores_supplier_returns_grn_idx ON public.stores_supplier_returns (grn_id);

ALTER TABLE public.stores_supplier_returns ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_stores_supplier_returns" ON public.stores_supplier_returns;
CREATE POLICY "auth_read_stores_supplier_returns" ON public.stores_supplier_returns FOR SELECT TO authenticated USING (true);

-- 2. Supplier-return boundary hook (replaces the always-false stub from script 164) -----------
CREATE OR REPLACE FUNCTION public.rmt_heat_supplier_returned(p_heat_source_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.stores_supplier_returns WHERE heat_source_id = p_heat_source_id);
$$;

-- 3. Record the full physical supplier return of ONE Rejected heat ---------------------------------
-- p_file: NULL for no attachment, otherwise { "path", "name", "size", "type" } of a file already stored in the bucket.
CREATE OR REPLACE FUNCTION public.stores_record_supplier_return(
  p_heat_source_id uuid,
  p_return_date    date,
  p_document_ref   text,
  p_file           jsonb,
  p_user_id        uuid,
  p_user_name      text
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_hs       public.grn_line_heat_sources%ROWTYPE;
  v_line     public.grn_line_items%ROWTYPE;
  v_grn      public.grn%ROWTYPE;
  v_dec      public.rmt_heat_decisions%ROWTYPE;
  v_ret      public.stores_supplier_returns%ROWTYPE;
  v_line_id  uuid;
  v_grn_id   uuid;
  v_uom      text;
  v_qty      numeric;
  v_ref      text := nullif(btrim(coalesce(p_document_ref, '')), '');
  v_today    date;
  v_rejected date;
  v_path     text;
  v_fname    text;
  v_fsize    bigint;
  v_ftype    text;
BEGIN
  IF p_heat_source_id IS NULL THEN
    RAISE EXCEPTION 'The heat to return was not identified. Nothing was recorded.';
  END IF;

  -- Lock order matches Receive into Stock: GRN first, then the heat.
  SELECT grn_line_item_id INTO v_line_id FROM public.grn_line_heat_sources WHERE id = p_heat_source_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The heat source was not found. Nothing was recorded.';
  END IF;
  SELECT grn_id INTO v_grn_id FROM public.grn_line_items WHERE id = v_line_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The GRN material line of this heat was not found. Nothing was recorded.';
  END IF;

  SELECT * INTO v_grn FROM public.grn WHERE id = v_grn_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The GRN of this heat was not found. Nothing was recorded.';
  END IF;

  SELECT * INTO v_hs FROM public.grn_line_heat_sources WHERE id = p_heat_source_id FOR UPDATE;

  -- Already returned: hand back the saved result, never record twice.
  SELECT * INTO v_ret FROM public.stores_supplier_returns WHERE heat_source_id = v_hs.id;
  IF FOUND THEN
    RETURN jsonb_build_object(
      'already_returned', true,
      'heat_source_id', v_hs.id,
      'heat_no', v_hs.heat_no,
      'qty', v_ret.returned_qty,
      'uom', v_ret.uom,
      'return_date', v_ret.return_date,
      'document_reference', v_ret.document_reference,
      'file_path', v_ret.file_path,
      'file_name', v_ret.file_name,
      'recorded_at', v_ret.recorded_at,
      'recorded_by', v_ret.recorded_by_name
    );
  END IF;

  IF v_grn.status IN ('Draft', 'Cancelled') THEN
    RAISE EXCEPTION 'GRN % is % and its material cannot be returned from here. Nothing was recorded.', coalesce(v_grn.grn_number, ''), v_grn.status;
  END IF;

  -- Stocked material is never a supplier return from this action.
  IF coalesce(v_hs.stock_received_qty, 0) > 0
     OR EXISTS (SELECT 1 FROM public.inventory_stock_sources WHERE heat_source_id = v_hs.id) THEN
    RAISE EXCEPTION 'Heat % has already been received into stock, so a supplier return cannot be recorded. Nothing was recorded.', v_hs.heat_no;
  END IF;

  -- Current effective Quality rejection, rechecked from the saved decision (not from what the screen showed).
  IF v_hs.qc_status <> 'Rejected' OR v_hs.testing_entry_id IS NULL THEN
    RAISE EXCEPTION 'Heat % is not currently Rejected. Reload the list. Nothing was recorded.', v_hs.heat_no;
  END IF;
  SELECT * INTO v_dec FROM public.rmt_heat_decisions WHERE entry_id = v_hs.testing_entry_id;
  IF NOT FOUND OR v_dec.decision <> 'Rejected' OR v_dec.decided_at IS NULL THEN
    RAISE EXCEPTION 'The Quality rejection for heat % is no longer in effect. Reload the list. Nothing was recorded.', v_hs.heat_no;
  END IF;

  SELECT * INTO v_line FROM public.grn_line_items WHERE id = v_hs.grn_line_item_id FOR UPDATE;

  v_qty := round(coalesce(v_hs.material_qty, 0), 3);
  IF v_qty <= 0 THEN
    RAISE EXCEPTION 'Heat % has no saved Material Qty. Nothing was recorded.', v_hs.heat_no;
  END IF;
  v_uom := coalesce(nullif(btrim(v_hs.uom), ''), nullif(btrim(v_line.uom), ''));
  IF v_uom IS NULL THEN
    RAISE EXCEPTION 'Heat % has no unit of measure. Nothing was recorded.', v_hs.heat_no;
  END IF;
  IF nullif(btrim(v_hs.uom), '') IS NOT NULL AND nullif(btrim(v_line.uom), '') IS NOT NULL
     AND lower(btrim(v_hs.uom)) <> lower(btrim(v_line.uom)) THEN
    RAISE EXCEPTION 'Heat % is recorded in % but the GRN line is in %. No unit conversion is applied - nothing was recorded.',
      v_hs.heat_no, v_hs.uom, v_line.uom;
  END IF;

  IF v_ref IS NULL THEN
    RAISE EXCEPTION 'Return Document Reference is required. Nothing was recorded.';
  END IF;
  IF length(v_ref) > 200 THEN
    RAISE EXCEPTION 'Return Document Reference can be at most 200 characters. Nothing was recorded.';
  END IF;

  -- Return Date: required, not in the future, not before the effective rejection date (IST). Same day is allowed.
  IF p_return_date IS NULL THEN
    RAISE EXCEPTION 'Return Date is required. Nothing was recorded.';
  END IF;
  v_today    := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_rejected := (v_dec.decided_at AT TIME ZONE 'Asia/Kolkata')::date;
  IF p_return_date > v_today THEN
    RAISE EXCEPTION 'Return Date cannot be in the future. Nothing was recorded.';
  END IF;
  IF p_return_date < v_rejected THEN
    RAISE EXCEPTION 'Return Date cannot be earlier than the Quality rejection date (%). Nothing was recorded.', to_char(v_rejected, 'DD Mon YYYY');
  END IF;

  IF p_file IS NOT NULL AND jsonb_typeof(p_file) = 'object' THEN
    v_path  := nullif(btrim(coalesce(p_file->>'path', '')), '');
    v_fname := nullif(btrim(coalesce(p_file->>'name', '')), '');
    v_fsize := nullif(p_file->>'size', '')::bigint;
    v_ftype := nullif(btrim(coalesce(p_file->>'type', '')), '');
    IF v_path IS NULL OR v_fname IS NULL THEN
      RAISE EXCEPTION 'The attached document is incomplete. Nothing was recorded.';
    END IF;
  END IF;

  INSERT INTO public.stores_supplier_returns (
    heat_source_id, grn_id, grn_number, grn_line_item_id, testing_entry_id,
    supplier_code, supplier_name, item_code, item_name, heat_no,
    rejection_reason, rejected_at, returned_qty, uom, return_date, document_reference,
    file_path, file_name, file_size, file_type, recorded_by, recorded_by_name
  ) VALUES (
    v_hs.id, v_grn.id, v_grn.grn_number, v_line.id, v_hs.testing_entry_id,
    v_grn.supplier_code, v_grn.supplier_name, v_line.item_code, v_line.item_name, v_hs.heat_no,
    v_dec.rejection_reason, v_dec.decided_at, v_qty, v_uom, p_return_date, v_ref,
    v_path, v_fname, v_fsize, v_ftype, p_user_id, p_user_name
  ) RETURNING * INTO v_ret;

  RETURN jsonb_build_object(
    'already_returned', false,
    'heat_source_id', v_hs.id,
    'heat_no', v_hs.heat_no,
    'qty', v_ret.returned_qty,
    'uom', v_ret.uom,
    'return_date', v_ret.return_date,
    'document_reference', v_ret.document_reference,
    'file_path', v_ret.file_path,
    'file_name', v_ret.file_name,
    'recorded_at', v_ret.recorded_at,
    'recorded_by', v_ret.recorded_by_name
  );
END;
$$;

REVOKE ALL ON FUNCTION public.stores_record_supplier_return(uuid, date, text, jsonb, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.stores_record_supplier_return(uuid, date, text, jsonb, uuid, text) TO service_role;

-- 4. Withdraw a Quality decision: identical to script 163, plus the supplier-return guard ------------------
CREATE OR REPLACE FUNCTION public.rmt_correct_decision(
  p_entry_id  uuid,
  p_reason    text,
  p_user_id   uuid,
  p_user_name text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_entry  public.raw_material_testing_entries%ROWTYPE;
  v_hs     public.grn_line_heat_sources%ROWTYPE;
  v_line   public.grn_line_items%ROWTYPE;
  v_dec    public.rmt_heat_decisions%ROWTYPE;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
BEGIN
  IF v_reason IS NULL THEN
    RAISE EXCEPTION 'Enter the reason for the correction.';
  END IF;
  IF length(v_reason) > 500 THEN
    RAISE EXCEPTION 'The correction reason can be at most 500 characters.';
  END IF;

  SELECT * INTO v_entry FROM public.raw_material_testing_entries WHERE id = p_entry_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The heat was not found. Reload and try again.';
  END IF;

  SELECT * INTO v_hs FROM public.grn_line_heat_sources WHERE testing_entry_id = p_entry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This heat has no recorded decision.';
  END IF;
  IF v_hs.qc_status = 'Pending' THEN
    RAISE EXCEPTION 'Heat % has no final decision to correct (it may already have been withdrawn).', v_hs.heat_no;
  END IF;

  IF v_hs.stock_received_qty > 0
     OR EXISTS (SELECT 1 FROM public.inventory_stock_sources WHERE heat_source_id = v_hs.id) THEN
    RAISE EXCEPTION 'Heat % has already been received into stock, so its decision cannot be corrected here.', v_hs.heat_no;
  END IF;

  IF public.rmt_heat_supplier_returned(v_hs.id) THEN
    RAISE EXCEPTION 'Heat % has been returned to the supplier, so its decision cannot be corrected here.', v_hs.heat_no;
  END IF;

  SELECT * INTO v_line FROM public.grn_line_items WHERE id = v_entry.grn_line_item_id FOR UPDATE;

  IF v_hs.qc_status = 'Approved' THEN
    IF coalesce(v_line.accepted_qty, 0) - v_hs.material_qty < coalesce(v_line.stock_received_qty, 0) THEN
      RAISE EXCEPTION 'Withdrawing this approval would leave less accepted quantity than has already been received into stock. Nothing was changed.';
    END IF;
    UPDATE public.grn_line_items SET accepted_qty = GREATEST(0, coalesce(accepted_qty, 0) - v_hs.material_qty) WHERE id = v_line.id;
  ELSE
    UPDATE public.grn_line_items SET rejected_qty = GREATEST(0, coalesce(rejected_qty, 0) - v_hs.material_qty) WHERE id = v_line.id;
  END IF;

  SELECT * INTO v_dec FROM public.rmt_heat_decisions WHERE entry_id = p_entry_id;

  UPDATE public.grn_line_heat_sources SET qc_status = 'Pending' WHERE id = v_hs.id;
  DELETE FROM public.rmt_heat_decisions WHERE entry_id = p_entry_id;

  INSERT INTO public.rmt_decision_history
    (entry_id, grn_line_item_id, heat_no, material_qty, uom, event, correction_reason,
     previous_decision, previous_rejection_reason, previous_decided_by_name, previous_decided_at, user_id, user_name)
  VALUES
    (p_entry_id, v_entry.grn_line_item_id, v_hs.heat_no, v_hs.material_qty, v_hs.uom, 'Correction Withdrawn', v_reason,
     v_hs.qc_status, v_dec.rejection_reason, v_dec.decided_by_name, v_dec.decided_at, p_user_id, p_user_name);

  PERFORM public.grn_refresh_ready_flag(v_line.grn_id);

  RETURN jsonb_build_object('ok', true, 'heat_no', v_hs.heat_no, 'withdrawn_decision', v_hs.qc_status);
END;
$$;

REVOKE ALL ON FUNCTION public.rmt_correct_decision(uuid, text, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rmt_correct_decision(uuid, text, uuid, text) TO service_role;

-- 5. Private bucket for return documents --------------------------------------------------------------
-- Files are stored as <heat_source_id>/<file_id>.<ext> and opened only through the authenticated
-- /api/stores/receiving/return routes (service role + short-lived signed URLs).
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('stores-supplier-returns', 'stores-supplier-returns', false, 20971520)
ON CONFLICT (id) DO UPDATE
SET file_size_limit = EXCLUDED.file_size_limit,
    public = false;
