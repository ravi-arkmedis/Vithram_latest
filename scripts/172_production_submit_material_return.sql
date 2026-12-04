-- 172: Work Order Operations -> Materials -> Return Unused Material -> Submit Return (Production side).
-- Run manually in the Supabase SQL editor. Safe to re-run. Run AFTER 158, 168, 169, 170 and 171.
--
-- What this adds (additive; no table or column is dropped, no existing function is changed):
--   1. inventory_material_returns.return_date (date, nullable): the ACTUAL handover date Production entered. Existing returns keep NULL and
--      the screens then fall back to the date they were submitted, exactly as before. submitted_at / submitted_by stay the ACTUAL
--      recording time / user (set automatically, never backdated).
--   2. stores_production_return_events: the event_type CHECK is widened to also allow 'Submitted', so the submission is retained in the
--      same read-only return History as the later send-back events.
--   3. production_submit_material_return(): ONE locked transaction that rechecks and saves together:
--        - the issued line belongs to the given Work Order, and line -> original reservation (issue) -> Heat source -> Item all agree
--        - Return Qty is positive, at most 3 decimals (the UOM-specific precision is enforced by the API as well)
--        - Return Date is a real date, not before the saved Issue Date and not in the future (IST)
--        - Return Qty fits what is still returnable from THAT issue: issued - every return already saved for it (Accepted, Awaiting
--          Stores and Sent Back for Correction each count once) - material dispatched to a vendor
--        - the new return (status 'Submitted' = Awaiting Stores), the submission History event and the pending-quantity protection are
--          saved together, or nothing is saved. The saved return row IS the protection: wo_material_return_submit(), stores_accept_production_return()
--          and Correct Issue (169) all count every saved return of an issue.
--      Same request_key = same submission: a double click, retry or lost response returns the saved result and adds nothing.
--      Nothing about the Item, Heat, quantity limit or Issue Date is read from the caller; the saved records decide.
--   4. A small guard trigger that stops the Return Date of a saved return being changed while it is Awaiting Stores or Accepted. It may
--      only change while the return is Sent Back for Correction (the separately specified Production correction path).
--
-- NO stock effect: Current, Reserved and Available Stock are not touched, no reservation is released and no Stock History event is written.
-- Material only becomes free Stores stock when Stores runs Confirm Receipt (170).
--
-- Locks: original issue row first, then the new return row - the same order as Confirm Receipt (170), Send Back (171) and Correct Issue
-- (169), so competing actions on the same issue serialise and only one valid outcome succeeds.
--
-- NOT covered here: vendor dispatch. No saved vendor-dispatch record references a Stores issue / reservation row yet (same boundary as
-- 169 / 170 / 171), so v_dispatched below is a fixed 0 placeholder. When such a record exists it must be added there; until then the
-- "dispatched material is excluded" check cannot be exercised.
-- NOT created here: Production's saved-return list, correction/resubmission and cancellation.

-- 1. Return Date ---------------------------------------------------------------------------------------------------------------
ALTER TABLE public.inventory_material_returns ADD COLUMN IF NOT EXISTS return_date date;

-- 2. History accepts the submission event ---------------------------------------------------------------------------------------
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
    CHECK (event_type IN ('Sent Back for Correction', 'Submitted'));
END
$do$;

-- 3. Submit Return -------------------------------------------------------------------------------------------------------------
-- Error codes at the start of the message: NOT_FOUND, CONNECTION, DATE, QUANTITY, KEY. Otherwise a plain message.
CREATE OR REPLACE FUNCTION public.production_submit_material_return(
  p_work_order_id uuid,
  p_issue_line_id uuid,
  p_qty           numeric,
  p_return_date   date,
  p_request_key   text,
  p_user_id       uuid,
  p_user_name     text
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $fn$
DECLARE
  v_existing     public.inventory_material_returns%ROWTYPE;
  v_line         public.stores_wo_issue_lines%ROWTYPE;
  v_hdr          public.stores_wo_issues%ROWTYPE;
  v_issue        public.inventory_material_issues%ROWTYPE;
  v_src          public.inventory_stock_sources%ROWTYPE;
  v_qty          numeric;
  v_today        date;
  v_issue_date   date;
  v_committed    numeric;
  v_dispatched   numeric := 0;
  v_returnable   numeric;
  v_ret_id       uuid;
  v_at           timestamptz;
BEGIN
  IF btrim(coalesce(p_request_key, '')) = '' THEN
    RAISE EXCEPTION 'KEY: A request key is required to submit a return. Nothing was saved.';
  END IF;
  IF p_work_order_id IS NULL OR p_issue_line_id IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: The issued material line was not identified. Nothing was saved.';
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

  -- Unlocked read, only to find the original reservation row to lock.
  SELECT l.* INTO v_line
    FROM public.stores_wo_issue_lines l
    JOIN public.stores_wo_issues h ON h.id = l.issue_id
   WHERE l.id = p_issue_line_id AND h.work_order_id = p_work_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: This issued material line was not found on this Work Order. Nothing was saved.';
  END IF;

  -- Retry / double click / lost response: the same request key returns the saved result and saves nothing.
  SELECT * INTO v_existing FROM public.inventory_material_returns WHERE request_key = p_request_key;
  IF FOUND THEN
    IF v_existing.issue_id IS DISTINCT FROM v_line.material_issue_id
       OR v_existing.work_order_id IS DISTINCT FROM p_work_order_id
       OR round(v_existing.quantity, 3) <> v_qty
       OR v_existing.return_date IS DISTINCT FROM p_return_date THEN
      RAISE EXCEPTION 'KEY: This request key was already used for a different return. Reload and try again. Nothing was saved.';
    END IF;
    RETURN jsonb_build_object(
      'already_submitted', true, 'return_id', v_existing.id, 'status', 'Awaiting Stores', 'quantity', v_existing.quantity,
      'return_date', v_existing.return_date, 'submitted_by', v_existing.submitted_by_name, 'submitted_at', v_existing.submitted_at
    );
  END IF;

  -- Lock order: original issue row, then the new return.
  SELECT * INTO v_issue FROM public.inventory_material_issues WHERE id = v_line.material_issue_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONNECTION: The original material issue for this line could not be found. Nothing was saved.';
  END IF;

  -- Re-check after the lock so two simultaneous submissions of the same entry save once.
  SELECT * INTO v_existing FROM public.inventory_material_returns WHERE request_key = p_request_key;
  IF FOUND THEN
    IF v_existing.issue_id IS DISTINCT FROM v_issue.id
       OR round(v_existing.quantity, 3) <> v_qty
       OR v_existing.return_date IS DISTINCT FROM p_return_date THEN
      RAISE EXCEPTION 'KEY: This request key was already used for a different return. Reload and try again. Nothing was saved.';
    END IF;
    RETURN jsonb_build_object(
      'already_submitted', true, 'return_id', v_existing.id, 'status', 'Awaiting Stores', 'quantity', v_existing.quantity,
      'return_date', v_existing.return_date, 'submitted_by', v_existing.submitted_by_name, 'submitted_at', v_existing.submitted_at
    );
  END IF;

  -- Re-read the line and header under the lock: a permitted Issue correction may have changed them while we waited.
  SELECT l.* INTO v_line FROM public.stores_wo_issue_lines l WHERE l.id = p_issue_line_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: This issued material line was not found. Nothing was saved.';
  END IF;
  SELECT * INTO v_hdr FROM public.stores_wo_issues WHERE id = v_line.issue_id;
  IF NOT FOUND OR v_hdr.work_order_id IS DISTINCT FROM p_work_order_id THEN
    RAISE EXCEPTION 'NOT_FOUND: This issued material line was not found on this Work Order. Nothing was saved.';
  END IF;

  -- Saved line -> original issue -> Heat source -> Item connections must agree.
  IF v_line.material_issue_id IS DISTINCT FROM v_issue.id
     OR v_issue.work_order_id      IS DISTINCT FROM p_work_order_id
     OR v_issue.stock_source_id    IS DISTINCT FROM v_line.stock_source_id
     OR v_issue.inventory_item_id  IS DISTINCT FROM v_line.inventory_item_id THEN
    RAISE EXCEPTION 'CONNECTION: The issued line does not match its original issue (Work Order, Heat source or Item). Nothing was saved.';
  END IF;

  SELECT * INTO v_src FROM public.inventory_stock_sources WHERE id = v_issue.stock_source_id;
  IF NOT FOUND OR v_src.inventory_item_id IS DISTINCT FROM v_issue.inventory_item_id THEN
    RAISE EXCEPTION 'CONNECTION: The original Heat source for this issue could not be matched to its Item. Nothing was saved.';
  END IF;

  -- Return Date: on or after the saved Issue Date, not in the future (IST).
  v_today      := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_issue_date := coalesce(v_issue.issue_date, v_hdr.issue_date);
  IF p_return_date > v_today THEN
    RAISE EXCEPTION 'DATE: Return Date cannot be in the future. Nothing was saved.';
  END IF;
  IF p_return_date < v_issue_date THEN
    RAISE EXCEPTION 'DATE: Return Date cannot be earlier than the Issue Date (%). Nothing was saved.', to_char(v_issue_date, 'DD Mon YYYY');
  END IF;

  -- Returnable from THIS issue only, in the issue's own UOM: every saved return of the issue counts once, whatever its status.
  SELECT coalesce(sum(r.quantity), 0) INTO v_committed
    FROM public.inventory_material_returns r
   WHERE r.issue_id = v_issue.id;

  -- Vendor dispatch boundary: see header. Fixed 0, not an assumption about a read that failed.
  v_returnable := v_issue.quantity - v_committed - v_dispatched;
  IF v_qty > round(v_returnable, 3) THEN
    RAISE EXCEPTION 'QUANTITY: Return Qty % is more than the % still returnable from this issue (issued %, already returned or pending %). Nothing was saved.',
      v_qty, round(greatest(v_returnable, 0), 3), round(v_issue.quantity, 3), round(v_committed, 3);
  END IF;

  v_at := now();

  INSERT INTO public.inventory_material_returns (
    request_key, issue_id, inventory_item_id, stock_source_id, work_order_id,
    quantity, status, submitted_by, submitted_by_name, submitted_at, return_date
  ) VALUES (
    p_request_key, v_issue.id, v_issue.inventory_item_id, v_issue.stock_source_id, v_issue.work_order_id,
    v_qty, 'Submitted', p_user_id, p_user_name, v_at, p_return_date
  ) RETURNING id INTO v_ret_id;

  INSERT INTO public.stores_production_return_events (
    return_id, event_no, event_type, previous_status, new_status, reason, return_qty, return_date, submission_version,
    issue_id, stock_source_id, acted_by, acted_by_name, acted_at, request_key
  ) VALUES (
    v_ret_id, 1, 'Submitted', 'Not submitted', 'Submitted', 'Return submitted to Stores by Production.', v_qty, p_return_date::timestamptz, 1,
    v_issue.id, v_issue.stock_source_id, p_user_id, p_user_name, v_at, 'submit:' || p_request_key
  );

  -- Deliberately no inventory_items / stock source / Stock History change here.
  RETURN jsonb_build_object(
    'already_submitted', false, 'return_id', v_ret_id, 'status', 'Awaiting Stores', 'quantity', v_qty,
    'return_date', p_return_date, 'submitted_by', p_user_name, 'submitted_at', v_at
  );
END;
$fn$;

REVOKE ALL ON FUNCTION public.production_submit_material_return(uuid, uuid, numeric, date, text, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.production_submit_material_return(uuid, uuid, numeric, date, text, uuid, text) TO service_role;

-- 4. Return Date is locked once saved ------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.inventory_material_returns_date_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  IF OLD.return_date IS DISTINCT FROM NEW.return_date AND OLD.status <> 'Sent Back for Correction' THEN
    RAISE EXCEPTION 'The Return Date of a saved return cannot be changed while it is Awaiting Stores or Accepted.';
  END IF;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_inventory_material_returns_date_guard ON public.inventory_material_returns;
CREATE TRIGGER trg_inventory_material_returns_date_guard
  BEFORE UPDATE ON public.inventory_material_returns
  FOR EACH ROW EXECUTE FUNCTION public.inventory_material_returns_date_guard();
