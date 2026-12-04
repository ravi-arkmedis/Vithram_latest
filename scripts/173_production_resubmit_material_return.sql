-- 173: Work Order Operations -> Materials -> Materials Issued by Stores -> Correct Return -> Resubmit Return (Production side).
-- Run manually in the Supabase SQL editor. Safe to re-run. Run AFTER 158, 168, 169, 170, 171 and 172.
--
-- What this adds (additive; no table or column is dropped, no existing function is changed):
--   1. stores_production_return_events: three nullable columns (previous_return_qty, previous_return_date, new_return_date) so a
--      resubmission event keeps the previous AND new Qty / Return Date, and the event_type CHECK also allows 'Resubmitted'.
--      Existing events keep NULL in the new columns and display exactly as before.
--   2. production_resubmit_material_return(): ONE locked transaction that rechecks and saves together:
--        - the return belongs to the given Work Order, is CURRENTLY 'Sent Back for Correction' (Awaiting Stores, Accepted and any other
--          status are rejected with no effect)
--        - the correction popup still describes the same saved send-back cycle: submission_version, saved Qty, saved Return Date and
--          send-back time all match what the popup opened with (an older popup can never overwrite a newer cycle, even when the
--          status is 'Sent Back for Correction' again)
--        - return -> original issue (reservation) -> issued line -> Stores issue -> Work Order, and Heat source -> Item all agree
--        - the new Qty is positive with at most 3 decimals (the UOM-specific precision is enforced by the API as well)
--        - the new Return Date is a real date, on or after the saved Stores Issue Date and not in the future (IST)
--        - the new Qty fits what is still returnable from THAT issue: issued - every OTHER saved return of the issue (Accepted, Awaiting
--          Stores, Sent Back for Correction) - material dispatched to a vendor. This return's OLD quantity is excluded and the proposed
--          quantity is counted once, in the issue's own UOM.
--        - the corrected Qty / Return Date, the status change Sent Back for Correction -> Awaiting Stores (Submitted) and the new History
--          event are saved together, or nothing is saved. The saved return row IS the pending-quantity protection (Stores acceptance,
--          Submit Return (172) and Correct Issue (169) all count every saved return of an issue), so the old protected quantity is
--          REPLACED by the new one in the same UPDATE: no second hold and no unprotected gap.
--      Same request_key = same resubmission: a double click, retry or lost response returns the saved result and adds nothing.
--      Nothing about the Item, Heat, issue, quantity limit, Issue Date or the original submission is read from the caller.
--
-- Kept unchanged on the return: submitted_by / submitted_by_name / submitted_at (the ORIGINAL submission), the latest send-back
-- columns, and every earlier History row. The actual resubmitting user and time are saved in the new History event (acted_by / acted_at).
-- submission_version goes up automatically (guard trigger from 171), which is what makes older popups stale.
--
-- NO stock effect: Current, Reserved and Available Stock are not touched, no reservation is released and no Stock History event is
-- written. Only Stores' Confirm Receipt (170) accepts the material.
--
-- Locks: original issue row first, then the return row - the same order as Confirm Receipt (170), Send Back (171), Submit Return (172)
-- and Correct Issue (169), so competing actions on the same issue serialise and only one valid outcome succeeds.
--
-- NOT covered here: vendor dispatch. No saved vendor-dispatch record references a Stores issue / reservation row yet (same boundary as
-- 169 / 170 / 171 / 172), so v_dispatched below is a fixed 0 placeholder. When such a record exists it must be added there; until then
-- the "dispatched material is excluded" check cannot be exercised.
-- NOT created here: Cancel Return.

-- 1. History columns and event type --------------------------------------------------------------------------------------------
ALTER TABLE public.stores_production_return_events ADD COLUMN IF NOT EXISTS previous_return_qty  numeric(18,3);
ALTER TABLE public.stores_production_return_events ADD COLUMN IF NOT EXISTS previous_return_date date;
ALTER TABLE public.stores_production_return_events ADD COLUMN IF NOT EXISTS new_return_date      date;

DO $do$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'public.stores_production_return_events'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) ILIKE '%event_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.stores_production_return_events DROP CONSTRAINT %I', c.conname);
  END LOOP;

  ALTER TABLE public.stores_production_return_events
    ADD CONSTRAINT stores_production_return_events_event_type_check
    CHECK (event_type IN ('Sent Back for Correction', 'Submitted', 'Resubmitted'));
END
$do$;

-- 2. Resubmit Return -----------------------------------------------------------------------------------------------------------
-- Error codes at the start of the message: NOT_FOUND, STATUS, STALE, CONNECTION, DATE, QUANTITY, KEY. Otherwise a plain message.
CREATE OR REPLACE FUNCTION public.production_resubmit_material_return(
  p_work_order_id          uuid,
  p_return_id              uuid,
  p_qty                    numeric,
  p_return_date            date,
  p_request_key            text,
  p_expected_version       integer,
  p_expected_quantity      numeric,
  p_expected_return_date   date,
  p_expected_sent_back_at  timestamptz,
  p_user_id                uuid,
  p_user_name              text
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $fn$
DECLARE
  v_pre          public.inventory_material_returns%ROWTYPE;
  v_ret          public.inventory_material_returns%ROWTYPE;
  v_issue        public.inventory_material_issues%ROWTYPE;
  v_line         public.stores_wo_issue_lines%ROWTYPE;
  v_hdr          public.stores_wo_issues%ROWTYPE;
  v_src          public.inventory_stock_sources%ROWTYPE;
  v_evt          public.stores_production_return_events%ROWTYPE;
  v_qty          numeric;
  v_today        date;
  v_issue_date   date;
  v_saved_date   date;
  v_line_count   integer;
  v_other        numeric;
  v_dispatched   numeric := 0;
  v_returnable   numeric;
  v_at           timestamptz;
  v_no           integer;
  v_new_version  integer;
  v_prev_qty     numeric;
  v_evt_id       uuid;
  v_event_key    text;
BEGIN
  IF btrim(coalesce(p_request_key, '')) = '' THEN
    RAISE EXCEPTION 'KEY: A request key is required to resubmit a return. Nothing was saved.';
  END IF;
  IF p_work_order_id IS NULL OR p_return_id IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: The return was not identified. Nothing was saved.';
  END IF;
  IF p_qty IS NULL OR p_qty <= 0 THEN
    RAISE EXCEPTION 'QUANTITY: Return Qty must be greater than zero. Nothing was saved.';
  END IF;
  IF p_qty <> round(p_qty, 3) THEN
    RAISE EXCEPTION 'QUANTITY: Return Qty allows at most 3 decimal places. Nothing was saved.';
  END IF;
  v_qty := round(p_qty, 3);
  IF p_return_date IS NULL THEN
    RAISE EXCEPTION 'DATE: Return Date is required. Nothing was saved.';
  END IF;
  IF p_expected_version IS NULL OR p_expected_quantity IS NULL OR p_expected_return_date IS NULL OR p_expected_sent_back_at IS NULL THEN
    RAISE EXCEPTION 'STALE: The entry shown in the popup could not be matched to the saved return. Reload and try again. Nothing was saved.';
  END IF;
  v_event_key := 'resubmit:' || p_request_key;

  -- Unlocked read, only to find the original issue row to lock.
  SELECT * INTO v_pre FROM public.inventory_material_returns WHERE id = p_return_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: This Production return was not found. Nothing was saved.';
  END IF;

  -- Lock order: original issue row, then the return.
  SELECT * INTO v_issue FROM public.inventory_material_issues WHERE id = v_pre.issue_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONNECTION: The original material issue for this return could not be found. Nothing was saved.';
  END IF;

  SELECT * INTO v_ret FROM public.inventory_material_returns WHERE id = p_return_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: This Production return was not found. Nothing was saved.';
  END IF;

  -- Retry / double click / lost response: the same request key returns the saved result and saves nothing.
  SELECT * INTO v_evt FROM public.stores_production_return_events WHERE request_key = v_event_key;
  IF FOUND THEN
    IF v_evt.return_id IS DISTINCT FROM v_ret.id
       OR round(v_evt.return_qty, 3) <> v_qty
       OR v_evt.new_return_date IS DISTINCT FROM p_return_date THEN
      RAISE EXCEPTION 'KEY: This request key was already used for a different correction. Reload and try again. Nothing was saved.';
    END IF;
    RETURN jsonb_build_object(
      'already_resubmitted', true, 'return_id', v_ret.id,
      'status', CASE WHEN v_ret.status = 'Submitted' THEN 'Awaiting Stores' ELSE v_ret.status END,
      'quantity', v_evt.return_qty, 'return_date', v_evt.new_return_date,
      'resubmitted_by', v_evt.acted_by_name, 'resubmitted_at', v_evt.acted_at, 'event_no', v_evt.event_no
    );
  END IF;

  IF v_ret.work_order_id IS DISTINCT FROM p_work_order_id THEN
    RAISE EXCEPTION 'NOT_FOUND: This return was not found on this Work Order. Nothing was saved.';
  END IF;

  -- Only a return that is CURRENTLY sent back may use this path.
  IF v_ret.status = 'Accepted' THEN
    RAISE EXCEPTION 'STATUS: This return has already been accepted by Stores and is locked. Nothing was saved.';
  END IF;
  IF v_ret.status = 'Submitted' THEN
    RAISE EXCEPTION 'STATUS: This return is already Awaiting Stores (it was resubmitted or changed since the popup was opened). Reload to see the latest. Nothing was saved.';
  END IF;
  IF v_ret.status <> 'Sent Back for Correction' THEN
    RAISE EXCEPTION 'STATUS: This return is %, not Sent Back for Correction, so it cannot be corrected here. Nothing was saved.', v_ret.status;
  END IF;

  -- The popup must still describe the same saved send-back cycle (a later cycle has a higher version and a newer send-back time).
  v_saved_date := coalesce(v_ret.return_date, (v_ret.submitted_at AT TIME ZONE 'Asia/Kolkata')::date);
  IF v_ret.submission_version <> p_expected_version
     OR round(v_ret.quantity, 3) <> round(p_expected_quantity, 3)
     OR v_saved_date <> p_expected_return_date
     OR v_ret.sent_back_at IS NULL
     OR date_trunc('milliseconds', v_ret.sent_back_at) <> date_trunc('milliseconds', p_expected_sent_back_at) THEN
    RAISE EXCEPTION 'STALE: This return has changed since the correction popup was opened (a newer send-back, Qty or date). Reload and review it before resubmitting. Nothing was saved.';
  END IF;

  -- Saved return -> original issue -> issued line -> Stores issue -> Work Order, and Heat source -> Item must all agree.
  IF v_ret.issue_id IS DISTINCT FROM v_issue.id
     OR v_ret.inventory_item_id IS DISTINCT FROM v_issue.inventory_item_id
     OR v_ret.stock_source_id   IS DISTINCT FROM v_issue.stock_source_id
     OR v_ret.work_order_id     IS DISTINCT FROM v_issue.work_order_id THEN
    RAISE EXCEPTION 'CONNECTION: The return does not match its original issue (Item, Heat source or Work Order). Nothing was saved.';
  END IF;

  SELECT count(*) INTO v_line_count FROM public.stores_wo_issue_lines WHERE material_issue_id = v_issue.id;
  IF v_line_count <> 1 THEN
    RAISE EXCEPTION 'CONNECTION: The original issue of this return is not linked to exactly one issued line. Nothing was saved.';
  END IF;
  SELECT * INTO v_line FROM public.stores_wo_issue_lines WHERE material_issue_id = v_issue.id;
  SELECT * INTO v_hdr FROM public.stores_wo_issues WHERE id = v_line.issue_id;
  IF NOT FOUND OR v_hdr.work_order_id IS DISTINCT FROM p_work_order_id
     OR v_line.stock_source_id   IS DISTINCT FROM v_issue.stock_source_id
     OR v_line.inventory_item_id IS DISTINCT FROM v_issue.inventory_item_id THEN
    RAISE EXCEPTION 'CONNECTION: The issued line does not match its original issue (Work Order, Heat source or Item). Nothing was saved.';
  END IF;

  SELECT * INTO v_src FROM public.inventory_stock_sources WHERE id = v_issue.stock_source_id;
  IF NOT FOUND OR v_src.inventory_item_id IS DISTINCT FROM v_issue.inventory_item_id THEN
    RAISE EXCEPTION 'CONNECTION: The original Heat source for this issue could not be matched to its Item. Nothing was saved.';
  END IF;

  -- Return Date: on or after the saved Stores Issue Date, not in the future (IST).
  v_today      := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_issue_date := coalesce(v_issue.issue_date, v_hdr.issue_date);
  IF v_issue_date IS NULL THEN
    RAISE EXCEPTION 'CONNECTION: The saved Issue Date of the original issue could not be read. Nothing was saved.';
  END IF;
  IF p_return_date > v_today THEN
    RAISE EXCEPTION 'DATE: Return Date cannot be in the future. Nothing was saved.';
  END IF;
  IF p_return_date < v_issue_date THEN
    RAISE EXCEPTION 'DATE: Return Date cannot be earlier than the Issue Date (%). Nothing was saved.', to_char(v_issue_date, 'DD Mon YYYY');
  END IF;

  -- Returnable from THIS issue only, in the issue's own UOM. This return's OLD quantity is excluded; the proposed quantity counts once.
  SELECT coalesce(sum(r.quantity), 0) INTO v_other
    FROM public.inventory_material_returns r
   WHERE r.issue_id = v_issue.id AND r.id <> v_ret.id;

  -- Vendor dispatch boundary: see header. Fixed 0, not an assumption about a read that failed.
  v_returnable := v_issue.quantity - v_other - v_dispatched;
  IF v_qty > round(v_returnable, 3) THEN
    RAISE EXCEPTION 'QUANTITY: Return Qty % is more than the % still returnable from this issue (issued %, other returns or pending %). Nothing was saved.',
      v_qty, round(greatest(v_returnable, 0), 3), round(v_issue.quantity, 3), round(v_other, 3);
  END IF;

  v_at       := now();
  v_prev_qty := v_ret.quantity;
  SELECT coalesce(max(event_no), 0) + 1 INTO v_no FROM public.stores_production_return_events WHERE return_id = v_ret.id;

  -- Same row, same save: corrected Qty / date, status back to Awaiting Stores. The saved Qty on the row is the pending protection,
  -- so the old protected quantity is replaced by the new one here. submitted_by / submitted_at (original submission) are untouched.
  UPDATE public.inventory_material_returns
     SET quantity = v_qty,
         return_date = p_return_date,
         status = 'Submitted'
   WHERE id = v_ret.id
  RETURNING submission_version INTO v_new_version;

  INSERT INTO public.stores_production_return_events (
    return_id, event_no, event_type, previous_status, new_status, reason, return_qty, return_date, submission_version,
    issue_id, stock_source_id, acted_by, acted_by_name, acted_at, request_key,
    previous_return_qty, previous_return_date, new_return_date
  ) VALUES (
    v_ret.id, v_no, 'Resubmitted', 'Sent Back for Correction', 'Awaiting Stores', 'Production corrected the return and resubmitted it to Stores.',
    v_qty, p_return_date::timestamptz, v_new_version,
    v_issue.id, v_issue.stock_source_id, p_user_id, p_user_name, v_at, v_event_key,
    v_prev_qty, v_saved_date, p_return_date
  ) RETURNING id INTO v_evt_id;

  -- Deliberately no inventory_items / stock source / Stock History change here.
  RETURN jsonb_build_object(
    'already_resubmitted', false, 'return_id', v_ret.id, 'status', 'Awaiting Stores', 'quantity', v_qty,
    'return_date', p_return_date, 'resubmitted_by', p_user_name, 'resubmitted_at', v_at, 'event_no', v_no
  );
END;
$fn$;

REVOKE ALL ON FUNCTION public.production_resubmit_material_return(uuid, uuid, numeric, date, text, integer, numeric, date, timestamptz, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.production_resubmit_material_return(uuid, uuid, numeric, date, text, integer, numeric, date, timestamptz, uuid, text) TO service_role;
