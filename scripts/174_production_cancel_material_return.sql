-- 174: Work Order Operations -> Materials -> Materials Issued by Stores -> Cancel Return (Production side).
-- Run manually in the Supabase SQL editor. Safe to re-run. Run AFTER 158, 168, 169, 170, 171, 172 and 173.
--
-- What this adds (additive; no table or column is dropped, no stock function is changed):
--   1. inventory_material_returns: status CHECK also allows 'Cancelled'; new columns cancellation_reason, cancelled_by,
--      cancelled_by_name, cancelled_at (the cancelling user and time are the ACTUAL user and time of the cancellation).
--   2. stores_production_return_events: event_type CHECK also allows 'Cancelled'. The cancellation is one more History row; every
--      earlier row (submission, send-backs, resubmissions) is kept as it is.
--   3. inventory_material_returns_guard(): the same rules as 171, plus
--        - a Cancelled return is locked (no edit, no re-open, no delete) from any route, including the old accept function
--        - a return can only become Cancelled from 'Submitted' (Awaiting Stores) or 'Sent Back for Correction', and the cancellation
--          may not change Qty, date, issue, source, Item, Work Order, submitter or request key
--   4. Pending-return protection: every place that adds up the saved returns of an issue to decide what is still returnable now
--      ignores Cancelled returns, so a cancelled entry stops holding quantity. These existing functions are patched in place by an
--      exact text replacement of ONE line each (the patch refuses to run if that line is not found exactly once):
--        stores_accept_production_return (170), production_resubmit_material_return (173), production_submit_material_return (172),
--        wo_material_return_submit (158, only if still present).
--      Nothing else in those functions changes. The pending / accepted totals shown on screen are already computed by status, so a
--      Cancelled return is not counted there either.
--   5. production_cancel_material_return(): ONE locked transaction that rechecks and saves together:
--        - the return belongs to the given Work Order and is CURRENTLY 'Submitted' (Awaiting Stores) or 'Sent Back for Correction'
--          (Accepted, Cancelled and any other status are rejected with no effect)
--        - the popup still describes the same saved cycle: status, submission_version, saved Qty, saved Return Date and send-back
--          time all match what the popup opened with (an older popup can never cancel a newer cycle, even if the status looks eligible)
--        - return -> original issue (reservation) -> issued line -> Stores issue -> Work Order, and Heat source -> Item all agree
--        - the Cancellation Reason is not blank or spaces only (max 1000 characters)
--        - Cancelled status, reason, user, time and the History event are saved together, or nothing is saved. The return keeps its
--          latest saved Qty / Return Date / original submission and all issue and source links; nothing is deleted or replaced.
--        - the return stops counting as pending because it is no longer Submitted / Sent Back for Correction (see 4).
--      Same request_key = same cancellation: a double click, retry or lost response returns the saved result and adds nothing.
--      Competing actions: the original issue row is locked first, then the return row - the same order as Confirm Receipt (170),
--      Send Back (171), Submit Return (172), Resubmit (173) and Correct Issue (169) - so cancellation and acceptance / send-back /
--      resubmission serialise and only one valid outcome succeeds; cancellation can never undo an acceptance.
--
-- NO stock effect: Current, Reserved and Available Stock are not touched, no reservation is released, no Stock History event is
-- written and no stock is added back to Stores. inventory_source_reserved_qty() releases ACCEPTED returns only, so a Cancelled return
-- leaves the reservation exactly as it was (the material is treated as still with Production).
--
-- Physical custody: the database cannot know whether material has physically been handed back. The screen therefore states, before
-- confirmation, that Cancel Return is only for an entry whose material has NOT actually been handed back.
--
-- NOT covered here: vendor dispatch. No saved vendor-dispatch record references a Stores issue / reservation row yet (same boundary
-- as 169 - 173), so no dispatch check can be exercised. Correct Issue (169) still refuses an issue that has ANY saved return,
-- cancelled ones included, so the retained History links are never orphaned.

-- 1. Status value and columns --------------------------------------------------------------------------------------------------
DO $do$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'public.inventory_material_returns'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) ILIKE '%''Submitted''%'
  LOOP
    EXECUTE format('ALTER TABLE public.inventory_material_returns DROP CONSTRAINT %I', c.conname);
  END LOOP;

  ALTER TABLE public.inventory_material_returns
    ADD CONSTRAINT inventory_material_returns_status_check
    CHECK (status IN ('Submitted', 'Sent Back for Correction', 'Accepted', 'Cancelled'));
END
$do$;

ALTER TABLE public.inventory_material_returns ADD COLUMN IF NOT EXISTS cancellation_reason text;
ALTER TABLE public.inventory_material_returns ADD COLUMN IF NOT EXISTS cancelled_by         uuid;
ALTER TABLE public.inventory_material_returns ADD COLUMN IF NOT EXISTS cancelled_by_name    text;
ALTER TABLE public.inventory_material_returns ADD COLUMN IF NOT EXISTS cancelled_at         timestamptz;

-- 2. History event type --------------------------------------------------------------------------------------------------------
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
    CHECK (event_type IN ('Sent Back for Correction', 'Submitted', 'Resubmitted', 'Cancelled'));
END
$do$;

-- 3. Guard: same rules as 171, plus the Cancelled rules ------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.inventory_material_returns_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'Accepted' THEN
      RAISE EXCEPTION 'An accepted return is locked and cannot be deleted.';
    END IF;
    IF OLD.status = 'Cancelled' THEN
      RAISE EXCEPTION 'A cancelled return is kept as a record and cannot be deleted.';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status = 'Accepted' THEN
    RAISE EXCEPTION 'An accepted return is locked and cannot be edited, cancelled, sent back, reconfirmed or reopened.';
  END IF;

  IF OLD.status = 'Cancelled' THEN
    RAISE EXCEPTION 'A cancelled return is locked and cannot be edited, corrected, resubmitted, accepted, sent back or reopened.';
  END IF;

  -- A sent-back return must be resubmitted by Production (back to Submitted) before Stores can accept it.
  IF OLD.status = 'Sent Back for Correction' AND NEW.status = 'Accepted' THEN
    RAISE EXCEPTION 'A return sent back for correction cannot be accepted until Production resubmits it.';
  END IF;

  IF NEW.status = 'Accepted' THEN
    IF (OLD.issue_id, OLD.inventory_item_id, OLD.stock_source_id, OLD.work_order_id, OLD.quantity, OLD.submitted_at, OLD.submitted_by, OLD.request_key)
       IS DISTINCT FROM
       (NEW.issue_id, NEW.inventory_item_id, NEW.stock_source_id, NEW.work_order_id, NEW.quantity, NEW.submitted_at, NEW.submitted_by, NEW.request_key) THEN
      RAISE EXCEPTION 'A return cannot be accepted with a changed quantity, date, issue or source.';
    END IF;
  END IF;

  IF NEW.status = 'Sent Back for Correction' AND OLD.status = 'Submitted' THEN
    IF (OLD.issue_id, OLD.inventory_item_id, OLD.stock_source_id, OLD.work_order_id, OLD.quantity, OLD.submitted_at, OLD.submitted_by, OLD.request_key, OLD.submission_version)
       IS DISTINCT FROM
       (NEW.issue_id, NEW.inventory_item_id, NEW.stock_source_id, NEW.work_order_id, NEW.quantity, NEW.submitted_at, NEW.submitted_by, NEW.request_key, NEW.submission_version) THEN
      RAISE EXCEPTION 'A return cannot be sent back with a changed quantity, date, issue or source.';
    END IF;
  END IF;

  -- Cancellation keeps the saved return exactly as it is; only the status and the cancellation columns change.
  IF NEW.status = 'Cancelled' THEN
    IF OLD.status NOT IN ('Submitted', 'Sent Back for Correction') THEN
      RAISE EXCEPTION 'Only a return that is Awaiting Stores or Sent Back for Correction can be cancelled.';
    END IF;
    IF (OLD.issue_id, OLD.inventory_item_id, OLD.stock_source_id, OLD.work_order_id, OLD.quantity, OLD.return_date, OLD.submitted_at, OLD.submitted_by, OLD.request_key, OLD.submission_version)
       IS DISTINCT FROM
       (NEW.issue_id, NEW.inventory_item_id, NEW.stock_source_id, NEW.work_order_id, NEW.quantity, NEW.return_date, NEW.submitted_at, NEW.submitted_by, NEW.request_key, NEW.submission_version) THEN
      RAISE EXCEPTION 'A return cannot be cancelled with a changed quantity, date, issue or source.';
    END IF;
  END IF;

  -- Production resubmission, or any change to a pending return's quantity / date, is a NEW submission.
  IF NEW.status = 'Submitted'
     AND (OLD.status = 'Sent Back for Correction' OR (OLD.quantity, OLD.submitted_at) IS DISTINCT FROM (NEW.quantity, NEW.submitted_at)) THEN
    NEW.submission_version := OLD.submission_version + 1;
  END IF;

  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_inventory_material_returns_guard ON public.inventory_material_returns;
CREATE TRIGGER trg_inventory_material_returns_guard
  BEFORE UPDATE OR DELETE ON public.inventory_material_returns
  FOR EACH ROW EXECUTE FUNCTION public.inventory_material_returns_guard();

-- 4. Cancelled returns stop holding quantity in the existing "still returnable" sums -------------------------------------------
-- One exact one-line replacement per function. If the line is already patched the function is left alone; if the expected line is not
-- found exactly once the script stops with an error and changes nothing further (nothing is guessed).
DO $do$
DECLARE
  p        text[];
  patches  text[][] := ARRAY[
    ARRAY['stores_accept_production_return',    'WHERE r.issue_id = v_issue.id AND r.id <> v_ret.id;',                                  'WHERE r.issue_id = v_issue.id AND r.id <> v_ret.id AND r.status <> ''Cancelled'';',                    'required'],
    ARRAY['production_resubmit_material_return', 'WHERE r.issue_id = v_issue.id AND r.id <> v_ret.id;',                                 'WHERE r.issue_id = v_issue.id AND r.id <> v_ret.id AND r.status <> ''Cancelled'';',                    'required'],
    ARRAY['production_submit_material_return',  'WHERE r.issue_id = v_issue.id;',                                                        'WHERE r.issue_id = v_issue.id AND r.status <> ''Cancelled'';',                                         'required'],
    ARRAY['wo_material_return_submit',          'FROM public.inventory_material_returns WHERE issue_id = v_issue.id;',                   'FROM public.inventory_material_returns WHERE issue_id = v_issue.id AND status <> ''Cancelled'';',     'optional']
  ];
  i        integer;
  fn       record;
  def      text;
  hits     integer;
  found_fn boolean;
BEGIN
  FOR i IN 1 .. array_length(patches, 1) LOOP
    found_fn := false;
    FOR fn IN
      SELECT p_.oid
        FROM pg_proc p_
        JOIN pg_namespace n ON n.oid = p_.pronamespace
       WHERE n.nspname = 'public' AND p_.proname = patches[i][1]
    LOOP
      found_fn := true;
      def  := pg_get_functiondef(fn.oid);
      hits := (length(def) - length(replace(def, patches[i][2], ''))) / length(patches[i][2]);

      IF hits = 0 AND position(patches[i][3] IN def) > 0 THEN
        RAISE NOTICE 'Function % already ignores Cancelled returns.', patches[i][1];
      ELSIF hits = 1 THEN
        EXECUTE replace(def, patches[i][2], patches[i][3]);
        RAISE NOTICE 'Function % now ignores Cancelled returns.', patches[i][1];
      ELSIF patches[i][4] = 'required' THEN
        RAISE EXCEPTION 'Function % could not be patched: the expected line was found % times (expected exactly 1). Nothing further was changed.', patches[i][1], hits;
      ELSE
        RAISE NOTICE 'Optional function % was not patched (expected line found % times).', patches[i][1], hits;
      END IF;
    END LOOP;

    IF NOT found_fn AND patches[i][4] = 'required' THEN
      RAISE EXCEPTION 'Function % was not found. Run scripts 158 - 173 first. Nothing further was changed.', patches[i][1];
    END IF;
  END LOOP;
END
$do$;

-- 5. Cancel Return -------------------------------------------------------------------------------------------------------------
-- Error codes at the start of the message: NOT_FOUND, STATUS, STALE, CONNECTION, REASON, KEY. Otherwise a plain message.
CREATE OR REPLACE FUNCTION public.production_cancel_material_return(
  p_work_order_id          uuid,
  p_return_id              uuid,
  p_reason                 text,
  p_request_key            text,
  p_expected_status        text,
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
  v_reason       text;
  v_saved_date   date;
  v_line_count   integer;
  v_at           timestamptz;
  v_no           integer;
  v_event_key    text;
BEGIN
  IF btrim(coalesce(p_request_key, '')) = '' THEN
    RAISE EXCEPTION 'KEY: A request key is required to cancel a return. Nothing was saved.';
  END IF;
  IF p_work_order_id IS NULL OR p_return_id IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: The return was not identified. Nothing was saved.';
  END IF;

  v_reason := btrim(coalesce(p_reason, ''));
  IF v_reason = '' THEN
    RAISE EXCEPTION 'REASON: A Cancellation Reason is required. Nothing was saved.';
  END IF;
  IF char_length(v_reason) > 1000 THEN
    RAISE EXCEPTION 'REASON: The Cancellation Reason is longer than 1000 characters. Nothing was saved.';
  END IF;

  IF p_expected_status IS NULL OR p_expected_status NOT IN ('Submitted', 'Sent Back for Correction')
     OR p_expected_version IS NULL OR p_expected_quantity IS NULL OR p_expected_return_date IS NULL THEN
    RAISE EXCEPTION 'STALE: The entry shown in the popup could not be matched to the saved return. Reload and try again. Nothing was saved.';
  END IF;
  v_event_key := 'cancel:' || p_request_key;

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
    IF v_evt.return_id IS DISTINCT FROM v_ret.id THEN
      RAISE EXCEPTION 'KEY: This request key was already used for a different return. Reload and try again. Nothing was saved.';
    END IF;
    RETURN jsonb_build_object(
      'already_cancelled', true, 'return_id', v_ret.id, 'status', 'Cancelled', 'quantity', v_evt.return_qty,
      'cancelled_by', v_evt.acted_by_name, 'cancelled_at', v_evt.acted_at, 'event_no', v_evt.event_no, 'reason', v_evt.reason
    );
  END IF;

  IF v_ret.work_order_id IS DISTINCT FROM p_work_order_id THEN
    RAISE EXCEPTION 'NOT_FOUND: This return was not found on this Work Order. Nothing was saved.';
  END IF;

  -- Only a return that is CURRENTLY Awaiting Stores or Sent Back for Correction may be cancelled.
  IF v_ret.status = 'Accepted' THEN
    RAISE EXCEPTION 'STATUS: This return has already been accepted by Stores and is locked. Nothing was saved.';
  END IF;
  IF v_ret.status = 'Cancelled' THEN
    RAISE EXCEPTION 'STATUS: This return has already been cancelled. Reload to see the latest. Nothing was saved.';
  END IF;
  IF v_ret.status NOT IN ('Submitted', 'Sent Back for Correction') THEN
    RAISE EXCEPTION 'STATUS: This return is %, so it cannot be cancelled. Nothing was saved.', v_ret.status;
  END IF;

  -- The popup must still describe the same saved cycle.
  v_saved_date := coalesce(v_ret.return_date, (v_ret.submitted_at AT TIME ZONE 'Asia/Kolkata')::date);
  IF v_ret.status <> p_expected_status
     OR v_ret.submission_version <> p_expected_version
     OR round(v_ret.quantity, 3) <> round(p_expected_quantity, 3)
     OR v_saved_date <> p_expected_return_date
     OR date_trunc('milliseconds', v_ret.sent_back_at) IS DISTINCT FROM date_trunc('milliseconds', p_expected_sent_back_at) THEN
    RAISE EXCEPTION 'STALE: This return has changed since the popup was opened (a newer correction, resubmission, send-back or date). Reload and review it before cancelling. Nothing was saved.';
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

  v_at := now();
  SELECT coalesce(max(event_no), 0) + 1 INTO v_no FROM public.stores_production_return_events WHERE return_id = v_ret.id;

  -- Same row, same save. Qty, Return Date, original submission and every link stay as they are; the return stops being pending
  -- because its status is no longer Submitted / Sent Back for Correction.
  UPDATE public.inventory_material_returns
     SET status = 'Cancelled',
         cancellation_reason = v_reason,
         cancelled_by = p_user_id,
         cancelled_by_name = p_user_name,
         cancelled_at = v_at
   WHERE id = v_ret.id;

  INSERT INTO public.stores_production_return_events (
    return_id, event_no, event_type, previous_status, new_status, reason, return_qty, return_date, submission_version,
    issue_id, stock_source_id, acted_by, acted_by_name, acted_at, request_key, new_return_date
  ) VALUES (
    v_ret.id, v_no, 'Cancelled', v_ret.status, 'Cancelled', v_reason, v_ret.quantity, v_saved_date::timestamptz, v_ret.submission_version,
    v_issue.id, v_issue.stock_source_id, p_user_id, p_user_name, v_at, v_event_key, v_saved_date
  );

  -- Deliberately no inventory_items / stock source / reservation / Stock History change here.
  RETURN jsonb_build_object(
    'already_cancelled', false, 'return_id', v_ret.id, 'status', 'Cancelled', 'quantity', v_ret.quantity,
    'cancelled_by', p_user_name, 'cancelled_at', v_at, 'event_no', v_no, 'reason', v_reason
  );
END;
$fn$;

REVOKE ALL ON FUNCTION public.production_cancel_material_return(uuid, uuid, text, text, text, integer, numeric, date, timestamptz, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.production_cancel_material_return(uuid, uuid, text, text, text, integer, numeric, date, timestamptz, uuid, text) TO service_role;
