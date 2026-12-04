-- ============================================================
-- 139_grn_qc_audit_and_rejection_remarks.sql
-- Run manually in the Supabase SQL Editor AFTER 138_grn_save_qc_allow_partial.sql.
--
-- 1. public.grn_qc_audit  - one row per SUCCESSFUL QC save, recording the
--    authenticated saving user and the actual save date/time separately from
--    the manually typed Inspector Name, plus the before/after result of every
--    Item line that was submitted.
-- 2. grn_save_qc()        - identical to script 138, plus:
--      * QC Remarks are required when Rejected Qty is recorded or increased
--        for an Item line.
--      * Accepted / Rejected Qty may have at most 3 decimal places.
--      * Writes the audit row in the SAME transaction. If anything fails the
--        whole save is rolled back, so no audit row exists for a failed save.
--
-- Receipt details (GRN header, Items, Received Qty, QC Required) are never
-- touched by this function. No existing data is modified. Safe to run again.
-- ============================================================

-- 1. Audit table -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.grn_qc_audit (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grn_id           uuid NOT NULL,            -- references public.grn(id), no FK constraint
  grn_number       text,
  saved_by         uuid,                     -- authenticated user who clicked Save QC Results
  saved_by_name    text,
  saved_at         timestamptz NOT NULL DEFAULT now(),
  inspector_name   text NOT NULL,            -- manually entered; independent of saved_by
  changes          jsonb NOT NULL            -- [{ line_id, item_code, previous_*, accepted_qty, rejected_qty, qc_remarks }]
);

CREATE INDEX IF NOT EXISTS idx_grn_qc_audit_grn_id ON public.grn_qc_audit (grn_id, saved_at DESC);

ALTER TABLE public.grn_qc_audit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "auth_read_grn_qc_audit" ON public.grn_qc_audit;
CREATE POLICY "auth_read_grn_qc_audit" ON public.grn_qc_audit FOR SELECT TO authenticated USING (true);

-- 2. grn_save_qc -----------------------------------------------------------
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
  v_grn      public.grn%ROWTYPE;
  v_line     public.grn_line_items%ROWTYPE;
  e          jsonb;
  v_acc      numeric;
  v_rej      numeric;
  v_remarks  text;
  v_status   text;
  v_tot_acc  numeric;
  v_tot_rej  numeric;
  v_qc_count integer;
  v_pending  integer;
  v_changes  jsonb := '[]'::jsonb;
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
    IF v_acc < coalesce(v_line.stock_received_qty, 0) THEN
      RAISE EXCEPTION '%: % has already been added to inventory, so Accepted Qty cannot be lower than that.',
        v_line.item_code, v_line.stock_received_qty::double precision;
    END IF;
    IF round(v_acc + v_rej, 3) < round(coalesce(v_line.received_qty, 0), 3)
       AND coalesce(v_line.stock_received_qty, 0) > 0 THEN
      RAISE EXCEPTION '%: stock has already been received for this item, so it must stay fully inspected (Accepted Qty + Rejected Qty = Received Qty).',
        v_line.item_code;
    END IF;

    v_remarks := NULLIF(btrim(coalesce(e->>'qc_remarks', '')), '');
    IF v_rej > coalesce(v_line.rejected_qty, 0) AND v_remarks IS NULL THEN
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
      'previous_accepted', coalesce(v_line.accepted_qty, 0),
      'previous_rejected', coalesce(v_line.rejected_qty, 0),
      'previous_remarks',  v_line.qc_remarks,
      'accepted_qty',      v_acc,
      'rejected_qty',      v_rej,
      'qc_remarks',        v_remarks
    ));

    UPDATE public.grn_line_items
       SET accepted_qty      = v_acc,
           rejected_qty      = v_rej,
           inspection_status = v_status,
           qc_remarks        = v_remarks
     WHERE id = v_line.id;
  END LOOP;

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
