-- 167: Stores -> Raw Material Receiving -> Correct Return (detail corrections of a saved supplier return) + read-only History.
-- Run manually in the Supabase SQL editor. Safe to re-run. Run AFTER 166.
--
-- What this adds:
--   1. stores_supplier_returns gets: correction_version (starts at 0, +1 per saved correction, used to stop a stale editor from
--      overwriting a newer correction), last_corrected_at / last_corrected_by_name (kept SEPARATE from the original Recorded At /
--      Recorded By, which are never changed) and original_* columns that keep the ORIGINAL Return Date, Document Reference and
--      document exactly as first recorded. Existing returns are back-filled; new returns are captured by a trigger, so the existing
--      stores_record_supplier_return() function is NOT changed.
--   2. stores_supplier_return_corrections      read-only History: one row per changed field per correction (field, previous value,
--                                               new value, previous/new file identity and name, reason, actual time and user).
--                                               UPDATE and DELETE are blocked by trigger.
--   3. stores_supplier_returns guard trigger   only Return Date, Return Document Reference and the attached document can change,
--                                               and only through stores_correct_supplier_return(). Source identity, Heat, quantity,
--                                               UOM, rejection details and the original recording can never be changed.
--   4. stores_correct_supplier_return()        ONE locked transaction: rechecks the saved return, the stale version, the date rules
--                                               and the reason, then saves the corrected details AND their History together. A repeated
--                                               submission with the same request id returns the saved result and adds nothing.
--
-- Not changed: Current / Reserved / Available Stock, Inventory Stock History, stock receipts, the physical return itself (it stays ONE
-- completed full return), Quality decisions, Raw Material Testing correction locks, sibling heats and ordinary GRN receiving.
-- Replaced files in the bucket are never deleted, so the original return evidence is retained.

-- 1. Extra columns on the saved return ------------------------------------------------------------------------
ALTER TABLE public.stores_supplier_returns
  ADD COLUMN IF NOT EXISTS correction_version        integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_corrected_at         timestamptz,
  ADD COLUMN IF NOT EXISTS last_corrected_by         uuid,
  ADD COLUMN IF NOT EXISTS last_corrected_by_name    text,
  ADD COLUMN IF NOT EXISTS original_return_date      date,
  ADD COLUMN IF NOT EXISTS original_document_reference text,
  ADD COLUMN IF NOT EXISTS original_file_path        text,
  ADD COLUMN IF NOT EXISTS original_file_name        text,
  ADD COLUMN IF NOT EXISTS original_file_size        bigint,
  ADD COLUMN IF NOT EXISTS original_file_type        text;

-- Existing returns have never been corrected, so their current values ARE the original recording.
UPDATE public.stores_supplier_returns
SET original_return_date        = return_date,
    original_document_reference = document_reference,
    original_file_path          = file_path,
    original_file_name          = file_name,
    original_file_size          = file_size,
    original_file_type          = file_type
WHERE original_return_date IS NULL;

-- New returns capture their original recording automatically (stores_record_supplier_return is left untouched).
CREATE OR REPLACE FUNCTION public.stores_supplier_returns_capture_original()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.original_return_date        := NEW.return_date;
  NEW.original_document_reference := NEW.document_reference;
  NEW.original_file_path          := NEW.file_path;
  NEW.original_file_name          := NEW.file_name;
  NEW.original_file_size          := NEW.file_size;
  NEW.original_file_type          := NEW.file_type;
  NEW.correction_version          := 0;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_stores_supplier_returns_capture_original ON public.stores_supplier_returns;
CREATE TRIGGER trg_stores_supplier_returns_capture_original
  BEFORE INSERT ON public.stores_supplier_returns
  FOR EACH ROW EXECUTE FUNCTION public.stores_supplier_returns_capture_original();

-- 2. Read-only History of corrections ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.stores_supplier_return_corrections (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  return_id          uuid NOT NULL REFERENCES public.stores_supplier_returns(id),
  heat_source_id     uuid NOT NULL,
  correction_no      integer NOT NULL,
  request_id         uuid NOT NULL,
  field_name         text NOT NULL CHECK (field_name IN ('return_date', 'document_reference', 'attachment')),
  previous_value     text,
  new_value          text,
  previous_file_path text,
  previous_file_name text,
  new_file_path      text,
  new_file_name      text,
  reason             text NOT NULL CHECK (btrim(reason) <> ''),
  corrected_by       uuid,
  corrected_by_name  text,
  corrected_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (return_id, correction_no, field_name)
);

CREATE INDEX IF NOT EXISTS stores_supplier_return_corrections_return_idx
  ON public.stores_supplier_return_corrections (return_id, correction_no);
CREATE INDEX IF NOT EXISTS stores_supplier_return_corrections_request_idx
  ON public.stores_supplier_return_corrections (return_id, request_id);

CREATE OR REPLACE FUNCTION public.stores_supplier_return_history_readonly()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Supplier return History is read-only and cannot be edited or deleted.';
END;
$$;

DROP TRIGGER IF EXISTS trg_stores_supplier_return_corrections_readonly ON public.stores_supplier_return_corrections;
CREATE TRIGGER trg_stores_supplier_return_corrections_readonly
  BEFORE UPDATE OR DELETE ON public.stores_supplier_return_corrections
  FOR EACH ROW EXECUTE FUNCTION public.stores_supplier_return_history_readonly();

ALTER TABLE public.stores_supplier_return_corrections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_stores_supplier_return_corrections" ON public.stores_supplier_return_corrections;
CREATE POLICY "auth_read_stores_supplier_return_corrections"
  ON public.stores_supplier_return_corrections FOR SELECT TO authenticated USING (true);

-- 3. Guard: only the three agreed detail fields can change, and only through the correction function ---------------
CREATE OR REPLACE FUNCTION public.stores_supplier_returns_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.id                IS DISTINCT FROM OLD.id
     OR NEW.heat_source_id    IS DISTINCT FROM OLD.heat_source_id
     OR NEW.grn_id            IS DISTINCT FROM OLD.grn_id
     OR NEW.grn_number        IS DISTINCT FROM OLD.grn_number
     OR NEW.grn_line_item_id  IS DISTINCT FROM OLD.grn_line_item_id
     OR NEW.testing_entry_id  IS DISTINCT FROM OLD.testing_entry_id
     OR NEW.supplier_code     IS DISTINCT FROM OLD.supplier_code
     OR NEW.supplier_name     IS DISTINCT FROM OLD.supplier_name
     OR NEW.item_code         IS DISTINCT FROM OLD.item_code
     OR NEW.item_name         IS DISTINCT FROM OLD.item_name
     OR NEW.heat_no           IS DISTINCT FROM OLD.heat_no
     OR NEW.rejection_reason  IS DISTINCT FROM OLD.rejection_reason
     OR NEW.rejected_at       IS DISTINCT FROM OLD.rejected_at
     OR NEW.returned_qty      IS DISTINCT FROM OLD.returned_qty
     OR NEW.uom               IS DISTINCT FROM OLD.uom
     OR NEW.recorded_by       IS DISTINCT FROM OLD.recorded_by
     OR NEW.recorded_by_name  IS DISTINCT FROM OLD.recorded_by_name
     OR NEW.recorded_at       IS DISTINCT FROM OLD.recorded_at
     OR (OLD.original_return_date IS NOT NULL AND (
          NEW.original_return_date        IS DISTINCT FROM OLD.original_return_date
       OR NEW.original_document_reference IS DISTINCT FROM OLD.original_document_reference
       OR NEW.original_file_path          IS DISTINCT FROM OLD.original_file_path
       OR NEW.original_file_name          IS DISTINCT FROM OLD.original_file_name
       OR NEW.original_file_size          IS DISTINCT FROM OLD.original_file_size
       OR NEW.original_file_type          IS DISTINCT FROM OLD.original_file_type))
  THEN
    RAISE EXCEPTION 'A saved supplier return''s source, Heat, quantity, UOM, rejection details and original recording cannot be changed.';
  END IF;

  IF (NEW.return_date         IS DISTINCT FROM OLD.return_date
      OR NEW.document_reference IS DISTINCT FROM OLD.document_reference
      OR NEW.file_path          IS DISTINCT FROM OLD.file_path
      OR NEW.file_name          IS DISTINCT FROM OLD.file_name
      OR NEW.file_size          IS DISTINCT FROM OLD.file_size
      OR NEW.file_type          IS DISTINCT FROM OLD.file_type
      OR NEW.correction_version IS DISTINCT FROM OLD.correction_version
      OR NEW.last_corrected_at  IS DISTINCT FROM OLD.last_corrected_at
      OR NEW.last_corrected_by  IS DISTINCT FROM OLD.last_corrected_by
      OR NEW.last_corrected_by_name IS DISTINCT FROM OLD.last_corrected_by_name)
     AND coalesce(current_setting('stores.return_correction', true), '') <> 'on'
  THEN
    RAISE EXCEPTION 'Supplier return details can only be changed through Correct Return, which records the reason and History.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_stores_supplier_returns_guard ON public.stores_supplier_returns;
CREATE TRIGGER trg_stores_supplier_returns_guard
  BEFORE UPDATE ON public.stores_supplier_returns
  FOR EACH ROW EXECUTE FUNCTION public.stores_supplier_returns_guard();

-- 4. Save a correction of ONE saved supplier return -------------------------------------------------------------------
-- p_file: NULL = attachment unchanged, otherwise { "path", "name", "size", "type" } of a file already stored in the bucket.
-- Errors start with a code the server maps to a status: STALE_CORRECTION, RETURN_NOT_FOUND, NO_CHANGE, otherwise a plain message.
CREATE OR REPLACE FUNCTION public.stores_correct_supplier_return(
  p_heat_source_id   uuid,
  p_expected_version integer,
  p_request_id       uuid,
  p_return_date      date,
  p_document_ref     text,
  p_file             jsonb,
  p_reason           text,
  p_user_id          uuid,
  p_user_name        text
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_ret      public.stores_supplier_returns%ROWTYPE;
  v_dec      public.rmt_heat_decisions%ROWTYPE;
  v_ref      text := nullif(btrim(coalesce(p_document_ref, '')), '');
  v_reason   text := nullif(btrim(coalesce(p_reason, '')), '');
  v_today    date;
  v_rejected date;
  v_no       integer;
  v_now      timestamptz := now();
  v_date_changed boolean;
  v_ref_changed  boolean;
  v_file_changed boolean := false;
  v_path     text;
  v_fname    text;
  v_fsize    bigint;
  v_ftype    text;
BEGIN
  IF p_heat_source_id IS NULL OR p_request_id IS NULL THEN
    RAISE EXCEPTION 'The return to correct was not identified. Nothing was changed.';
  END IF;

  SELECT * INTO v_ret FROM public.stores_supplier_returns WHERE heat_source_id = p_heat_source_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RETURN_NOT_FOUND: No supplier return is saved for this heat. Nothing was changed.';
  END IF;

  -- Same request already saved (double click / retry after an uncertain result): hand back the saved state, add nothing.
  IF EXISTS (SELECT 1 FROM public.stores_supplier_return_corrections WHERE return_id = v_ret.id AND request_id = p_request_id) THEN
    RETURN jsonb_build_object(
      'already_applied', true,
      'heat_source_id', v_ret.heat_source_id,
      'correction_version', v_ret.correction_version,
      'return_date', v_ret.return_date,
      'document_reference', v_ret.document_reference,
      'file_path', v_ret.file_path,
      'file_name', v_ret.file_name,
      'last_corrected_at', v_ret.last_corrected_at,
      'last_corrected_by', v_ret.last_corrected_by_name
    );
  END IF;

  IF p_expected_version IS NULL OR v_ret.correction_version <> p_expected_version THEN
    RAISE EXCEPTION 'STALE_CORRECTION: This return was corrected by someone else after you opened it. Reload to see the latest saved values. Nothing was changed.';
  END IF;

  IF v_reason IS NULL THEN
    RAISE EXCEPTION 'Correction Reason is required. Nothing was changed.';
  END IF;
  IF length(v_reason) > 500 THEN
    RAISE EXCEPTION 'Correction Reason can be at most 500 characters. Nothing was changed.';
  END IF;

  IF v_ref IS NULL THEN
    RAISE EXCEPTION 'Return Document Reference is required. Nothing was changed.';
  END IF;
  IF length(v_ref) > 200 THEN
    RAISE EXCEPTION 'Return Document Reference can be at most 200 characters. Nothing was changed.';
  END IF;

  IF p_return_date IS NULL THEN
    RAISE EXCEPTION 'Return Date is required. Nothing was changed.';
  END IF;
  v_today := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  SELECT * INTO v_dec FROM public.rmt_heat_decisions WHERE entry_id = v_ret.testing_entry_id;
  v_rejected := (coalesce(v_dec.decided_at, v_ret.rejected_at) AT TIME ZONE 'Asia/Kolkata')::date;
  IF p_return_date > v_today THEN
    RAISE EXCEPTION 'Return Date cannot be in the future. Nothing was changed.';
  END IF;
  IF v_rejected IS NOT NULL AND p_return_date < v_rejected THEN
    RAISE EXCEPTION 'Return Date cannot be earlier than the Quality rejection date (%). Nothing was changed.', to_char(v_rejected, 'DD Mon YYYY');
  END IF;

  IF p_file IS NOT NULL AND jsonb_typeof(p_file) = 'object' THEN
    v_path  := nullif(btrim(coalesce(p_file->>'path', '')), '');
    v_fname := nullif(btrim(coalesce(p_file->>'name', '')), '');
    v_fsize := nullif(p_file->>'size', '')::bigint;
    v_ftype := nullif(btrim(coalesce(p_file->>'type', '')), '');
    IF v_path IS NULL OR v_fname IS NULL THEN
      RAISE EXCEPTION 'The attached document is incomplete. Nothing was changed.';
    END IF;
    v_file_changed := v_path IS DISTINCT FROM v_ret.file_path;
  END IF;

  v_date_changed := p_return_date IS DISTINCT FROM v_ret.return_date;
  v_ref_changed  := v_ref IS DISTINCT FROM btrim(v_ret.document_reference);

  IF NOT (v_date_changed OR v_ref_changed OR v_file_changed) THEN
    RAISE EXCEPTION 'NO_CHANGE: Nothing was changed - the Return Date, Document Reference and document are the same as the saved values.';
  END IF;

  v_no := v_ret.correction_version + 1;

  IF v_date_changed THEN
    INSERT INTO public.stores_supplier_return_corrections
      (return_id, heat_source_id, correction_no, request_id, field_name, previous_value, new_value, reason, corrected_by, corrected_by_name, corrected_at)
    VALUES
      (v_ret.id, v_ret.heat_source_id, v_no, p_request_id, 'return_date', v_ret.return_date::text, p_return_date::text, v_reason, p_user_id, p_user_name, v_now);
  END IF;
  IF v_ref_changed THEN
    INSERT INTO public.stores_supplier_return_corrections
      (return_id, heat_source_id, correction_no, request_id, field_name, previous_value, new_value, reason, corrected_by, corrected_by_name, corrected_at)
    VALUES
      (v_ret.id, v_ret.heat_source_id, v_no, p_request_id, 'document_reference', v_ret.document_reference, v_ref, v_reason, p_user_id, p_user_name, v_now);
  END IF;
  IF v_file_changed THEN
    INSERT INTO public.stores_supplier_return_corrections
      (return_id, heat_source_id, correction_no, request_id, field_name, previous_value, new_value,
       previous_file_path, previous_file_name, new_file_path, new_file_name, reason, corrected_by, corrected_by_name, corrected_at)
    VALUES
      (v_ret.id, v_ret.heat_source_id, v_no, p_request_id, 'attachment', v_ret.file_name, v_fname,
       v_ret.file_path, v_ret.file_name, v_path, v_fname, v_reason, p_user_id, p_user_name, v_now);
  END IF;

  PERFORM set_config('stores.return_correction', 'on', true);

  UPDATE public.stores_supplier_returns SET
    return_date            = p_return_date,
    document_reference     = v_ref,
    file_path              = CASE WHEN v_file_changed THEN v_path  ELSE file_path END,
    file_name              = CASE WHEN v_file_changed THEN v_fname ELSE file_name END,
    file_size              = CASE WHEN v_file_changed THEN v_fsize ELSE file_size END,
    file_type              = CASE WHEN v_file_changed THEN v_ftype ELSE file_type END,
    correction_version     = v_no,
    last_corrected_at      = v_now,
    last_corrected_by      = p_user_id,
    last_corrected_by_name = p_user_name
  WHERE id = v_ret.id
  RETURNING * INTO v_ret;

  RETURN jsonb_build_object(
    'already_applied', false,
    'heat_source_id', v_ret.heat_source_id,
    'correction_version', v_ret.correction_version,
    'return_date', v_ret.return_date,
    'document_reference', v_ret.document_reference,
    'file_path', v_ret.file_path,
    'file_name', v_ret.file_name,
    'last_corrected_at', v_ret.last_corrected_at,
    'last_corrected_by', v_ret.last_corrected_by_name
  );
END;
$$;

REVOKE ALL ON FUNCTION public.stores_correct_supplier_return(uuid, integer, uuid, date, text, jsonb, text, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.stores_correct_supplier_return(uuid, integer, uuid, date, text, jsonb, text, uuid, text) TO service_role;
