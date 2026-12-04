-- 169: Stores -> Issue to Production -> Correct Issue (source and Issue Date only) + read-only correction History.
-- Run manually in the Supabase SQL editor. Safe to re-run. Run AFTER 158, 165 and 168.
--
-- What this adds (additive; nothing is dropped):
--   1. stores_wo_issues.correction_version        counts successful corrections; an editor opened on an older version is refused (stale).
--   2. stores_wo_issue_corrections                one immutable header per successful correction: reason, old/new Issue Date,
--                                                 correcting user and ACTUAL correction time (the original Issued By / Recorded At stay
--                                                 untouched on stores_wo_issues). UNIQUE request_id makes a retry return the saved result.
--   3. stores_wo_issue_correction_lines           one immutable row per material line per correction: old/new source, GRN and Heat.
--   4. stores_wo_issue_readonly()                 re-created: saved issue rows are still read-only and undeletable. The ONLY exception is an
--                                                 UPDATE issued from stores_correct_wo_issue() (transaction-local flag) that touches only the
--                                                 Issue Date / source columns. WO, Item, Issued Qty, UOM, request id and original audit stay locked.
--   5. stores_correct_wo_issue()                  ONE locked transaction that rechecks access-independent rules and saves the corrected
--                                                 references/date, the reservation reassignment and the old/new History together, or nothing:
--                                                   - quantities / UOM / WO / Items are read from the saved issue, never from the caller
--                                                   - blocked once ANY Production return exists against any line of this issue
--                                                     (a pending 'Submitted' return already blocks; Stores acceptance is not the trigger).
--                                                     Return submission locks the same reservation row, so a concurrent submit and a
--                                                     correction serialise: whichever commits first decides.
--                                                   - a CHANGED source must be the Item's own, in the issued UOM, a Heat received into stock by
--                                                     Stores with Quality approval still in effect, and its FREE quantity (received - reserved)
--                                                     must cover the FULL issued quantity. The original reservation is only moved after every
--                                                     check has passed. A RETAINED source is never rejected because this issue's own
--                                                     reservation reduced its free quantity.
--                                                   - Issue Date: required, not in the future (IST), not before WO Release, not before the
--                                                     stock receipt date of ANY resulting source (unchanged lines included)
--                                                   - Correction Reason: required, non-blank
--                                                   - reservations move by updating the SAME reservation row (inventory_material_issues):
--                                                     old source Reserved down / Available up, new source Reserved up / Available down.
--                                                     Current Stock of both sources and every Item total (Current / Reserved / Available) are
--                                                     NOT touched; no receipt, return, consumption or dispatch row is created.
--
-- Not changed: Confirm Issue & Reserve (168), Handover & Returns functions (158), Production return submit/accept, GRN receiving,
-- Raw Material Testing, Work Order tables / status flow / amendment function, Stock History events (the original rows stay; their
-- source now reads the effective corrected source and the trail is in the correction tables below).
-- NOT covered here: vendor dispatch. No saved vendor-dispatch record references a Stores issue / reservation row yet, so there is
-- nothing to check. When one is introduced it must be added to the dependency check below.

-- 1. Version counter ----------------------------------------------------------------------------------------------
ALTER TABLE public.stores_wo_issues ADD COLUMN IF NOT EXISTS correction_version integer NOT NULL DEFAULT 0;

-- 2. Correction history (immutable) -------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.stores_wo_issue_corrections (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_id           uuid NOT NULL REFERENCES public.stores_wo_issues(id),
  correction_no      integer NOT NULL,
  request_id         uuid NOT NULL UNIQUE,
  reason             text NOT NULL CHECK (btrim(reason) <> ''),
  old_issue_date     date NOT NULL,
  new_issue_date     date NOT NULL,
  corrected_by       uuid,
  corrected_by_name  text,
  corrected_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (issue_id, correction_no)
);

CREATE TABLE IF NOT EXISTS public.stores_wo_issue_correction_lines (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  correction_id       uuid NOT NULL REFERENCES public.stores_wo_issue_corrections(id),
  line_no             integer NOT NULL,
  inventory_item_id   uuid NOT NULL,
  item_code           text,
  item_name           text,
  old_stock_source_id uuid NOT NULL,
  new_stock_source_id uuid NOT NULL,
  old_grn_number      text,
  new_grn_number      text,
  old_heat_no         text,
  new_heat_no         text,
  UNIQUE (correction_id, line_no)
);

CREATE INDEX IF NOT EXISTS idx_stores_wo_issue_corrections_issue ON public.stores_wo_issue_corrections (issue_id);
CREATE INDEX IF NOT EXISTS idx_stores_wo_issue_correction_lines_corr ON public.stores_wo_issue_correction_lines (correction_id);

CREATE OR REPLACE FUNCTION public.stores_wo_issue_correction_readonly()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Issue correction History is read-only and cannot be edited or deleted.';
END;
$$;

DROP TRIGGER IF EXISTS trg_stores_wo_issue_corrections_readonly ON public.stores_wo_issue_corrections;
CREATE TRIGGER trg_stores_wo_issue_corrections_readonly
  BEFORE UPDATE OR DELETE ON public.stores_wo_issue_corrections
  FOR EACH ROW EXECUTE FUNCTION public.stores_wo_issue_correction_readonly();

DROP TRIGGER IF EXISTS trg_stores_wo_issue_correction_lines_readonly ON public.stores_wo_issue_correction_lines;
CREATE TRIGGER trg_stores_wo_issue_correction_lines_readonly
  BEFORE UPDATE OR DELETE ON public.stores_wo_issue_correction_lines
  FOR EACH ROW EXECUTE FUNCTION public.stores_wo_issue_correction_readonly();

ALTER TABLE public.stores_wo_issue_corrections      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stores_wo_issue_correction_lines ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_stores_wo_issue_corrections"      ON public.stores_wo_issue_corrections;
DROP POLICY IF EXISTS "auth_read_stores_wo_issue_correction_lines" ON public.stores_wo_issue_correction_lines;
CREATE POLICY "auth_read_stores_wo_issue_corrections"      ON public.stores_wo_issue_corrections      FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_read_stores_wo_issue_correction_lines" ON public.stores_wo_issue_correction_lines FOR SELECT TO authenticated USING (true);

-- 3. Saved issue stays read-only, except for the guarded correction update ------------------------------------------
CREATE OR REPLACE FUNCTION public.stores_wo_issue_readonly()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND coalesce(current_setting('app.stores_issue_correction', true), '') = 'on' THEN
    IF TG_TABLE_NAME = 'stores_wo_issues' THEN
      IF (OLD.id, OLD.work_order_id, OLD.wo_number, OLD.amendment_no, OLD.request_id, OLD.issued_by, OLD.issued_by_name, OLD.recorded_at)
         IS DISTINCT FROM
         (NEW.id, NEW.work_order_id, NEW.wo_number, NEW.amendment_no, NEW.request_id, NEW.issued_by, NEW.issued_by_name, NEW.recorded_at) THEN
        RAISE EXCEPTION 'Only the Issue Date can be corrected on a saved issue.';
      END IF;
      RETURN NEW;
    ELSIF TG_TABLE_NAME = 'stores_wo_issue_lines' THEN
      IF (OLD.id, OLD.issue_id, OLD.line_no, OLD.inventory_item_id, OLD.item_code, OLD.item_name, OLD.planned_qty, OLD.issued_qty, OLD.uom, OLD.material_issue_id)
         IS DISTINCT FROM
         (NEW.id, NEW.issue_id, NEW.line_no, NEW.inventory_item_id, NEW.item_code, NEW.item_name, NEW.planned_qty, NEW.issued_qty, NEW.uom, NEW.material_issue_id) THEN
        RAISE EXCEPTION 'Only the source can be corrected on a saved issue line. Material, quantity and UOM are locked.';
      END IF;
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'A saved Stores issue is read-only. Use the Correct Issue action for permitted corrections.';
END;
$$;

-- 4. Correct Issue --------------------------------------------------------------------------------------------------
-- p_selections: [ { "inventory_item_id": uuid, "stock_source_id": uuid }, ... ]  exactly ONE per issued line (the retained source is sent as is).
-- Error codes at the start of the message: STALE_EDITOR, DEPENDENCY, NO_CHANGE. Otherwise a plain message.
CREATE OR REPLACE FUNCTION public.stores_correct_wo_issue(
  p_work_order_id    uuid,
  p_request_id       uuid,
  p_expected_version integer,
  p_issue_date       date,
  p_selections       jsonb,
  p_reason           text,
  p_user_id          uuid,
  p_user_name        text
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_wo        public.work_orders%ROWTYPE;
  v_issue     public.stores_wo_issues%ROWTYPE;
  v_done      public.stores_wo_issue_corrections%ROWTYPE;
  v_done_wo   uuid;
  v_line      public.stores_wo_issue_lines%ROWTYPE;
  v_src       public.inventory_stock_sources%ROWTYPE;
  v_hs        public.grn_line_heat_sources%ROWTYPE;
  v_dec       public.rmt_heat_decisions%ROWTYPE;
  v_reason    text;
  v_today     date;
  v_release   date;
  v_src_date  date;
  v_avail     numeric;
  v_new_id    uuid;
  v_line_cnt  integer;
  v_sel_cnt   integer;
  v_dist_cnt  integer;
  v_changed   boolean := false;
  v_corr_id   uuid;
  v_corr_no   integer;
  v_corr_at   timestamptz;
BEGIN
  IF p_work_order_id IS NULL OR p_request_id IS NULL THEN
    RAISE EXCEPTION 'The correction request was not identified. Nothing was changed.';
  END IF;

  -- Same lock order as Confirm Issue: Work Order first, so a correction and an issue/second correction serialise.
  SELECT * INTO v_wo FROM public.work_orders WHERE id = p_work_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The Work Order was not found. Nothing was changed.';
  END IF;

  -- A retry of an already saved correction returns that saved result and changes nothing.
  SELECT c.* INTO v_done FROM public.stores_wo_issue_corrections c WHERE c.request_id = p_request_id;
  IF FOUND THEN
    SELECT work_order_id INTO v_done_wo FROM public.stores_wo_issues WHERE id = v_done.issue_id;
    IF v_done_wo IS DISTINCT FROM p_work_order_id THEN
      RAISE EXCEPTION 'This request belongs to a different Work Order. Nothing was changed.';
    END IF;
    RETURN jsonb_build_object(
      'already_corrected', true, 'correction_no', v_done.correction_no, 'issue_date', v_done.new_issue_date,
      'corrected_at', v_done.corrected_at, 'corrected_by', v_done.corrected_by_name
    );
  END IF;

  SELECT * INTO v_issue FROM public.stores_wo_issues WHERE work_order_id = p_work_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No material has been issued for this Work Order, so there is nothing to correct. Nothing was changed.';
  END IF;

  IF p_expected_version IS NULL OR v_issue.correction_version <> p_expected_version THEN
    RAISE EXCEPTION 'STALE_EDITOR: This issue was corrected after you opened it. Reload to see the latest saved details, then correct again if still needed. Nothing was changed.';
  END IF;

  v_reason := btrim(coalesce(p_reason, ''));
  IF v_reason = '' THEN
    RAISE EXCEPTION 'Correction Reason is required. Nothing was changed.';
  END IF;
  IF p_issue_date IS NULL THEN
    RAISE EXCEPTION 'Issue Date is required. Nothing was changed.';
  END IF;
  v_today := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  IF p_issue_date > v_today THEN
    RAISE EXCEPTION 'Issue Date cannot be in the future. Nothing was changed.';
  END IF;

  SELECT (min(event_at) AT TIME ZONE 'Asia/Kolkata')::date INTO v_release
    FROM public.work_order_history WHERE wo_id = v_wo.id AND action = 'Released';
  IF v_release IS NULL THEN
    v_release := (v_wo.created_at AT TIME ZONE 'Asia/Kolkata')::date;
  END IF;
  IF p_issue_date < v_release THEN
    RAISE EXCEPTION 'Issue Date cannot be earlier than the Work Order Release date (%). Nothing was changed.', to_char(v_release, 'DD Mon YYYY');
  END IF;

  -- Selections: exactly one per saved issue line, only for this issue's own Items. Quantities are never read from the caller.
  SELECT count(*) INTO v_line_cnt FROM public.stores_wo_issue_lines WHERE issue_id = v_issue.id;
  IF p_selections IS NULL OR jsonb_typeof(p_selections) <> 'array' THEN
    RAISE EXCEPTION 'A source must be provided for every material line. Nothing was changed.';
  END IF;
  SELECT count(*) INTO v_sel_cnt FROM jsonb_array_elements(p_selections);
  SELECT count(DISTINCT s->>'inventory_item_id') INTO v_dist_cnt FROM jsonb_array_elements(p_selections) s;
  IF v_sel_cnt <> v_line_cnt OR v_dist_cnt <> v_line_cnt THEN
    RAISE EXCEPTION 'Exactly one source must be provided for each of the % issued material lines. Nothing was changed.', v_line_cnt;
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_selections) s
     WHERE nullif(s->>'stock_source_id', '') IS NULL
        OR NOT EXISTS (SELECT 1 FROM public.stores_wo_issue_lines l
                        WHERE l.issue_id = v_issue.id AND l.inventory_item_id::text = s->>'inventory_item_id')
  ) THEN
    RAISE EXCEPTION 'The selected sources do not match the issued material lines. Nothing was changed.';
  END IF;

  -- Lock every reservation row of this issue. Production return submission locks the same row, so a return recorded at the
  -- same moment either commits first (and blocks this correction below) or waits until this correction is saved.
  PERFORM 1 FROM public.inventory_material_issues
   WHERE id IN (SELECT material_issue_id FROM public.stores_wo_issue_lines WHERE issue_id = v_issue.id)
   ORDER BY id FOR UPDATE;

  -- Dependency boundary. A missing table or any lookup failure raises and blocks the correction: absence of the check is never read as "no dependency".
  IF EXISTS (
    SELECT 1 FROM public.inventory_material_returns r
     WHERE r.issue_id IN (SELECT material_issue_id FROM public.stores_wo_issue_lines WHERE issue_id = v_issue.id)
  ) THEN
    RAISE EXCEPTION 'DEPENDENCY: A Production return has already been recorded against this issue, so it can no longer be corrected. Nothing was changed.';
  END IF;

  -- Lock the current and the proposed sources in a fixed order (no deadlock with another issue or correction).
  PERFORM 1 FROM public.inventory_stock_sources s
   WHERE s.id IN (
     SELECT l.stock_source_id FROM public.stores_wo_issue_lines l WHERE l.issue_id = v_issue.id
     UNION
     SELECT nullif(x->>'stock_source_id', '')::uuid FROM jsonb_array_elements(p_selections) x
   )
   ORDER BY s.id FOR UPDATE;

  -- Validate EVERYTHING before anything is moved.
  FOR v_line IN SELECT * FROM public.stores_wo_issue_lines WHERE issue_id = v_issue.id ORDER BY line_no LOOP
    SELECT nullif(x->>'stock_source_id', '')::uuid INTO v_new_id
      FROM jsonb_array_elements(p_selections) x WHERE x->>'inventory_item_id' = v_line.inventory_item_id::text;

    SELECT * INTO v_src FROM public.inventory_stock_sources WHERE id = v_new_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The source selected for % no longer exists. Nothing was changed.', coalesce(v_line.item_code, 'a material');
    END IF;

    IF v_new_id <> v_line.stock_source_id THEN
      v_changed := true;

      IF v_src.inventory_item_id <> v_line.inventory_item_id THEN
        RAISE EXCEPTION 'The selected source for % belongs to a different Item. Nothing was changed.', coalesce(v_line.item_code, 'a material');
      END IF;
      IF v_src.heat_source_id IS NULL OR v_src.testing_entry_id IS NULL OR nullif(btrim(coalesce(v_src.heat_no, '')), '') IS NULL THEN
        RAISE EXCEPTION 'The selected source for % is not a Quality-approved Heat received into stock. Nothing was changed.', v_line.item_code;
      END IF;
      IF lower(btrim(coalesce(v_src.uom, ''))) <> lower(btrim(coalesce(v_line.uom, ''))) THEN
        RAISE EXCEPTION 'The selected source for % is in % but the issue is in %. No unit conversion is applied. Nothing was changed.',
          v_line.item_code, coalesce(v_src.uom, 'no unit'), coalesce(v_line.uom, 'no unit');
      END IF;

      SELECT * INTO v_hs FROM public.grn_line_heat_sources WHERE id = v_src.heat_source_id;
      IF NOT FOUND OR v_hs.qc_status <> 'Approved' OR coalesce(v_hs.stock_received_qty, 0) <= 0 THEN
        RAISE EXCEPTION 'Heat % (%) is not approved and received into stock. Nothing was changed.', v_src.heat_no, v_line.item_code;
      END IF;
      SELECT * INTO v_dec FROM public.rmt_heat_decisions WHERE entry_id = v_src.testing_entry_id;
      IF NOT FOUND OR v_dec.decision <> 'Approved' THEN
        RAISE EXCEPTION 'The Quality approval for Heat % (%) is not in effect. Nothing was changed.', v_src.heat_no, v_line.item_code;
      END IF;

      -- The old reservation is still in place here, so the replacement is judged on its own free quantity only.
      v_avail := v_src.posted_qty - public.inventory_source_reserved_qty(v_src.id);
      IF round(v_avail, 3) < round(v_line.issued_qty, 3) THEN
        RAISE EXCEPTION 'Heat % (%) has only % free but % was issued. One source must cover the full issued quantity - select another source. Nothing was changed.',
          v_src.heat_no, v_line.item_code, round(v_avail, 3), round(v_line.issued_qty, 3);
      END IF;
    END IF;

    -- Date against EVERY resulting source, retained ones included.
    v_src_date := coalesce(v_src.stock_receipt_date, (v_src.posted_at AT TIME ZONE 'Asia/Kolkata')::date);
    IF p_issue_date < v_src_date THEN
      RAISE EXCEPTION 'Issue Date cannot be earlier than the stock receipt date (%) of Heat % (%). Nothing was changed.',
        to_char(v_src_date, 'DD Mon YYYY'), coalesce(v_src.heat_no, '-'), coalesce(v_line.item_code, 'a material');
    END IF;
  END LOOP;

  IF NOT v_changed AND p_issue_date = v_issue.issue_date THEN
    RAISE EXCEPTION 'NO_CHANGE: Nothing was changed - the source and Issue Date are the same as the saved issue.';
  END IF;

  -- Apply: history header, history lines, reservation rows, issue lines and the issue, all in this one transaction.
  v_corr_no := v_issue.correction_version + 1;
  INSERT INTO public.stores_wo_issue_corrections (issue_id, correction_no, request_id, reason, old_issue_date, new_issue_date, corrected_by, corrected_by_name)
  VALUES (v_issue.id, v_corr_no, p_request_id, v_reason, v_issue.issue_date, p_issue_date, p_user_id, p_user_name)
  RETURNING id, corrected_at INTO v_corr_id, v_corr_at;

  PERFORM set_config('app.stores_issue_correction', 'on', true);

  FOR v_line IN SELECT * FROM public.stores_wo_issue_lines WHERE issue_id = v_issue.id ORDER BY line_no LOOP
    SELECT nullif(x->>'stock_source_id', '')::uuid INTO v_new_id
      FROM jsonb_array_elements(p_selections) x WHERE x->>'inventory_item_id' = v_line.inventory_item_id::text;
    SELECT * INTO v_src FROM public.inventory_stock_sources WHERE id = v_new_id;

    INSERT INTO public.stores_wo_issue_correction_lines (
      correction_id, line_no, inventory_item_id, item_code, item_name,
      old_stock_source_id, new_stock_source_id, old_grn_number, new_grn_number, old_heat_no, new_heat_no
    ) VALUES (
      v_corr_id, v_line.line_no, v_line.inventory_item_id, v_line.item_code, v_line.item_name,
      v_line.stock_source_id, v_new_id, v_line.grn_number, v_src.grn_number, v_line.heat_no, v_src.heat_no
    );

    IF v_new_id <> v_line.stock_source_id THEN
      -- Same reservation row, same quantity: only the source it is held against changes. Item totals are not touched.
      UPDATE public.inventory_material_issues
         SET stock_source_id = v_new_id, heat_no = v_src.heat_no
       WHERE id = v_line.material_issue_id;

      UPDATE public.stores_wo_issue_lines
         SET stock_source_id = v_new_id, grn_id = v_src.grn_id, grn_number = v_src.grn_number,
             grn_line_item_id = v_src.grn_line_item_id, heat_source_id = v_src.heat_source_id,
             testing_entry_id = v_src.testing_entry_id, heat_no = v_src.heat_no
       WHERE id = v_line.id;
    END IF;
  END LOOP;

  IF p_issue_date <> v_issue.issue_date THEN
    UPDATE public.inventory_material_issues SET issue_date = p_issue_date
     WHERE id IN (SELECT material_issue_id FROM public.stores_wo_issue_lines WHERE issue_id = v_issue.id);
  END IF;

  UPDATE public.stores_wo_issues
     SET issue_date = p_issue_date, correction_version = v_corr_no
   WHERE id = v_issue.id;

  PERFORM set_config('app.stores_issue_correction', 'off', true);

  RETURN jsonb_build_object(
    'already_corrected', false, 'correction_no', v_corr_no, 'issue_date', p_issue_date,
    'corrected_at', v_corr_at, 'corrected_by', p_user_name
  );
END;
$$;

REVOKE ALL ON FUNCTION public.stores_correct_wo_issue(uuid, uuid, integer, date, jsonb, text, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.stores_correct_wo_issue(uuid, uuid, integer, date, jsonb, text, uuid, text) TO service_role;
