-- 163: Raw Material Testing - Quality Decision per Heat Number (Approve for Use / Reject) and Correct Entry.
-- Run manually in the Supabase SQL editor. Safe to re-run. Run AFTER 162.
--
-- What this adds (all additive; no existing function, table or column is changed or removed):
--   1. rmt_heat_decisions         the CURRENT effective decision of a heat: who, when and (for Reject) why. One row per heat.
--   2. rmt_decision_history       append-only History of every decision and every Correct Entry withdrawal, with the previous
--                                 decision, reason, user and time. Nothing here is ever updated or deleted.
--   3. rmt_heat_missing_text()    plain-language list of what is missing for a heat (used in the Approve block message).
--   4. rmt_decide_heat()          the explicit action. ONE heat at a time, under a lock on that heat's grn_line_heat_sources row:
--                                   - Approved: only when sending is recorded AND rmt_heat_report_status() says the heat's
--                                     report evidence covers every requested test (re-checked here, not trusted from the screen)
--                                   - Rejected: a reason is mandatory
--                                   - a repeated identical request returns the saved decision (no duplicate, no second effect)
--                                   - a conflicting request on a decided heat is refused
--                                 Effect on the existing Stores flow (nothing new is invented):
--                                   - grn_line_heat_sources.qc_status becomes 'Approved' / 'Rejected' (the field Receive into
--                                     Stock already reads, script 159)
--                                   - Approved adds the heat's own Material Qty to the line's accepted_qty, which is what the
--                                     existing "Ready for Stores" figure is built from; Rejected adds it to rejected_qty
--                                   - the Ready for Stores flag is refreshed with the existing grn_refresh_ready_flag()
--                                 It does NOT touch Current Stock, Available Stock, reservations, stores_transactions,
--                                 inventory_stock_sources, supplier returns, disposal or any financial record.
--   5. rmt_correct_decision()     Correct Entry for a mistaken decision, allowed ONLY while nothing has been received into stock for
--                                 that heat. A reason is required. It withdraws that heat's decision effect (qc_status back to
--                                 'Pending', accepted_qty / rejected_qty reduced by the heat's own qty), keeps the prior decision
--                                 in History, and requires a fresh Quality review. Other heats and shared reports are untouched.
--                                 After a Stores receipt it refuses: this step never reverses stock.
--
-- Known limit: this codebase has no GRN supplier-return record, so the "physical supplier return" boundary cannot be checked
-- here. Only the Stores stock-receipt boundary is enforced. Add the supplier-return check to rmt_correct_decision() once such a
-- record exists.
--
-- Not changed: grn_receive_into_stock, grn_save_qc, grn_line_ready_qty, grn_line_stores_ready_qty, rmt_save_entries,
-- rmt_save_report, Current Stock, Available / Reserved, Work Orders, Stores, Inventory.

-- 1. Current decision --------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rmt_heat_decisions (
  entry_id          uuid PRIMARY KEY REFERENCES public.raw_material_testing_entries(id),
  grn_line_item_id  uuid NOT NULL,
  decision          text NOT NULL CHECK (decision IN ('Approved', 'Rejected')),
  rejection_reason  text CHECK (rejection_reason IS NULL OR btrim(rejection_reason) <> ''),
  decided_by        uuid,
  decided_by_name   text,
  decided_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rmt_heat_decisions_reason_chk CHECK (
    (decision = 'Rejected' AND rejection_reason IS NOT NULL) OR (decision = 'Approved' AND rejection_reason IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS idx_rmt_heat_decisions_line ON public.rmt_heat_decisions (grn_line_item_id);

-- 2. History (append-only) ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rmt_decision_history (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id                  uuid NOT NULL,
  grn_line_item_id          uuid NOT NULL,
  heat_no                   text,
  material_qty              numeric(18,3),
  uom                       text,
  event                     text NOT NULL CHECK (event IN ('Approved', 'Rejected', 'Correction Withdrawn')),
  rejection_reason          text,
  correction_reason         text,
  previous_decision         text,
  previous_rejection_reason text,
  previous_decided_by_name  text,
  previous_decided_at       timestamptz,
  user_id                   uuid,
  user_name                 text,
  created_at                timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_rmt_decision_history_line ON public.rmt_decision_history (grn_line_item_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rmt_decision_history_entry ON public.rmt_decision_history (entry_id);

ALTER TABLE public.rmt_heat_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rmt_decision_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_rmt_heat_decisions" ON public.rmt_heat_decisions;
CREATE POLICY "auth_read_rmt_heat_decisions" ON public.rmt_heat_decisions FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "auth_read_rmt_decision_history" ON public.rmt_decision_history;
CREATE POLICY "auth_read_rmt_decision_history" ON public.rmt_decision_history FOR SELECT TO authenticated USING (true);

-- 3. What is missing for a heat (NULL when its report evidence is complete) --------------
CREATE OR REPLACE FUNCTION public.rmt_heat_missing_text(p_entry_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_entry   public.raw_material_testing_entries%ROWTYPE;
  v_links   integer;
  v_fields  text[];
  v_ut      boolean;
  v_chem    boolean;
  v_parts   text[] := '{}';
  v_pending text[] := '{}';
BEGIN
  SELECT * INTO v_entry FROM public.raw_material_testing_entries WHERE id = p_entry_id;
  IF NOT FOUND THEN
    RETURN 'the heat was not found';
  END IF;
  IF v_entry.tests_requested IS NULL THEN
    RETURN 'Tests Requested is not recorded';
  END IF;

  SELECT count(*) INTO v_links FROM public.rmt_report_heats WHERE entry_id = p_entry_id;
  IF v_links = 0 THEN
    RETURN 'no laboratory report has been saved for this heat';
  END IF;

  SELECT array_agg(DISTINCT f) INTO v_fields
    FROM (
      SELECT unnest(ARRAY[
               CASE WHEN r.file_path     IS NULL THEN 'Report file' END,
               CASE WHEN r.report_number IS NULL THEN 'Report Number' END,
               CASE WHEN r.report_date   IS NULL THEN 'Report Date' END,
               CASE WHEN rh.tests_covered IS NULL THEN 'Tests Covered' END
             ]) AS f
        FROM public.rmt_report_heats rh
        JOIN public.rmt_reports r ON r.id = rh.report_id
       WHERE rh.entry_id = p_entry_id
    ) x
   WHERE f IS NOT NULL;
  IF v_fields IS NOT NULL THEN
    v_parts := v_parts || ('Report details incomplete - ' || array_to_string(ARRAY(SELECT u || ' missing' FROM unnest(v_fields) u), ', '));
  END IF;

  SELECT coalesce(bool_or(rh.tests_covered IN ('UT', 'Both')), false),
         coalesce(bool_or(rh.tests_covered IN ('Chemical', 'Both')), false)
    INTO v_ut, v_chem
    FROM public.rmt_report_heats rh
    JOIN public.rmt_reports r ON r.id = rh.report_id
   WHERE rh.entry_id = p_entry_id
     AND r.file_path IS NOT NULL AND r.report_number IS NOT NULL AND r.report_date IS NOT NULL
     AND rh.tests_covered IS NOT NULL;

  IF v_entry.tests_requested IN ('UT', 'Both') AND NOT v_ut THEN v_pending := v_pending || 'UT'; END IF;
  IF v_entry.tests_requested IN ('Chemical', 'Both') AND NOT v_chem THEN v_pending := v_pending || 'Chemical'; END IF;
  IF array_length(v_pending, 1) > 0 THEN
    v_parts := v_parts || (array_to_string(v_pending, ' and ') || ' report coverage pending');
  END IF;

  IF array_length(v_parts, 1) IS NULL THEN
    RETURN NULL;
  END IF;
  RETURN array_to_string(v_parts, '; ');
END;
$$;

-- 4. Approve for Use / Reject (one heat) -----------------------------------------------
CREATE OR REPLACE FUNCTION public.rmt_decide_heat(
  p_entry_id  uuid,
  p_decision  text,      -- 'Approved' | 'Rejected'
  p_reason    text,      -- mandatory for 'Rejected', ignored for 'Approved'
  p_user_id   uuid,
  p_user_name text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_entry    public.raw_material_testing_entries%ROWTYPE;
  v_hs       public.grn_line_heat_sources%ROWTYPE;
  v_line     public.grn_line_items%ROWTYPE;
  v_reason   text := nullif(btrim(coalesce(p_reason, '')), '');
  v_complete boolean;
  v_missing  text;
  v_sent     text;
BEGIN
  IF p_decision IS NULL OR p_decision NOT IN ('Approved', 'Rejected') THEN
    RAISE EXCEPTION 'The decision must be Approved or Rejected.';
  END IF;

  SELECT * INTO v_entry FROM public.raw_material_testing_entries WHERE id = p_entry_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The heat was not found. Reload and try again.';
  END IF;

  -- Same lock order as Receive into Stock: the heat row first, then the line row.
  SELECT * INTO v_hs FROM public.grn_line_heat_sources WHERE testing_entry_id = p_entry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Heat % needs both a Heat Number and a Material Qty saved before a Quality decision can be recorded.', coalesce(v_entry.heat_no, '(no Heat Number)');
  END IF;

  IF v_hs.qc_status <> 'Pending' THEN
    IF v_hs.qc_status = p_decision THEN
      RETURN jsonb_build_object('ok', true, 'already_recorded', true, 'decision', v_hs.qc_status);
    END IF;
    RAISE EXCEPTION 'Heat % already has a final decision (%). Use the Correct Entry process to change it.', v_hs.heat_no, v_hs.qc_status;
  END IF;
  IF v_hs.stock_received_qty > 0 THEN
    RAISE EXCEPTION 'Heat % has already been received into stock.', v_hs.heat_no;
  END IF;

  PERFORM public.rmt_assert_line_ok(v_entry.grn_line_item_id);

  IF p_decision = 'Rejected' THEN
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'Enter the Rejection Reason.';
    END IF;
    IF length(v_reason) > 500 THEN
      RAISE EXCEPTION 'Rejection Reason can be at most 500 characters.';
    END IF;
  ELSE
    v_reason := NULL;

    SELECT status INTO v_sent FROM public.rmt_sendings WHERE grn_line_item_id = v_entry.grn_line_item_id;
    IF v_sent IS DISTINCT FROM 'Sent' THEN
      RAISE EXCEPTION 'Approval blocked for Heat %: sample sending has not been recorded.', v_hs.heat_no;
    END IF;

    SELECT s.complete INTO v_complete FROM public.rmt_heat_report_status(v_entry.grn_line_item_id) s WHERE s.entry_id = p_entry_id;
    IF v_complete IS NOT TRUE THEN
      v_missing := public.rmt_heat_missing_text(p_entry_id);
      RAISE EXCEPTION 'Approval blocked for Heat %: %.', v_hs.heat_no, coalesce(v_missing, 'the report evidence is not complete');
    END IF;
  END IF;

  SELECT * INTO v_line FROM public.grn_line_items WHERE id = v_entry.grn_line_item_id FOR UPDATE;

  UPDATE public.grn_line_heat_sources SET qc_status = p_decision WHERE id = v_hs.id;

  IF p_decision = 'Approved' THEN
    UPDATE public.grn_line_items SET accepted_qty = coalesce(accepted_qty, 0) + v_hs.material_qty WHERE id = v_line.id;
  ELSE
    UPDATE public.grn_line_items SET rejected_qty = coalesce(rejected_qty, 0) + v_hs.material_qty WHERE id = v_line.id;
  END IF;

  SELECT * INTO v_line FROM public.grn_line_items WHERE id = v_line.id;
  IF round(coalesce(v_line.accepted_qty, 0) + coalesce(v_line.rejected_qty, 0), 3) > round(coalesce(v_line.received_qty, 0), 3) THEN
    RAISE EXCEPTION 'Accepted plus Rejected quantity on this receipt line would exceed the Received Qty. Nothing was saved.';
  END IF;

  INSERT INTO public.rmt_heat_decisions (entry_id, grn_line_item_id, decision, rejection_reason, decided_by, decided_by_name, decided_at)
  VALUES (p_entry_id, v_entry.grn_line_item_id, p_decision, v_reason, p_user_id, p_user_name, now())
  ON CONFLICT (entry_id) DO UPDATE
    SET decision = EXCLUDED.decision, rejection_reason = EXCLUDED.rejection_reason,
        decided_by = EXCLUDED.decided_by, decided_by_name = EXCLUDED.decided_by_name, decided_at = EXCLUDED.decided_at;

  INSERT INTO public.rmt_decision_history
    (entry_id, grn_line_item_id, heat_no, material_qty, uom, event, rejection_reason, user_id, user_name)
  VALUES
    (p_entry_id, v_entry.grn_line_item_id, v_hs.heat_no, v_hs.material_qty, v_hs.uom, p_decision, v_reason, p_user_id, p_user_name);

  PERFORM public.grn_refresh_ready_flag(v_line.grn_id);

  RETURN jsonb_build_object('ok', true, 'already_recorded', false, 'decision', p_decision, 'heat_no', v_hs.heat_no);
END;
$$;

-- 5. Correct Entry: withdraw a decision before any Stores receipt ----------------------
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

REVOKE ALL ON FUNCTION public.rmt_decide_heat(uuid, text, text, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rmt_correct_decision(uuid, text, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rmt_decide_heat(uuid, text, text, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.rmt_correct_decision(uuid, text, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.rmt_heat_missing_text(uuid) TO service_role;
