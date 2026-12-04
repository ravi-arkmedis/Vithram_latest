-- 171: Stores -> Raw Material Receiving -> Returns from Production -> Send Back for Correction.
-- Run manually in the Supabase SQL editor. Safe to re-run. Run AFTER 158 and 170.
--
-- What this adds (additive; no table or column is dropped, no stock function is changed):
--   1. inventory_material_returns: new status value 'Sent Back for Correction' (status CHECK widened) and new columns
--        submission_version  - starts at 1 and goes up each time Production resubmits or changes a pending return, so an old popup
--                              can never attach its reason to a newer submission that merely looks the same
--        send_back_reason / sent_back_by / sent_back_by_name / sent_back_at - the LATEST send-back, for screens that read the return row
--   2. stores_production_return_events: read-only History. One row per genuine send-back (previous / new status, reason, actual user,
--      actual time, the quantity / date / version that was sent back). Rows can never be edited or deleted, so later send-back /
--      resubmission cycles never overwrite earlier ones.
--   3. stores_send_back_production_return(): ONE locked transaction that rechecks and saves together:
--        - the return is still 'Submitted' (Awaiting Stores); Accepted, Sent Back, or anything else is rejected with no effect
--        - the submission is unchanged since the popup opened (version, Return Qty, Return Date)
--        - return -> original issue -> source -> Item connections agree
--        - the status change, the latest-reason columns and the History row are saved together, or nothing is saved
--      Same request_key = same send-back: a retry / double click / lost response returns the saved result and adds no second event.
--      Nothing is read from the caller except the reason, the request key and the values the popup showed (used only to detect change).
--   4. inventory_material_returns_guard() (created in 170) is REPLACED with the same rules plus:
--        - a return that is Sent Back for Correction can NOT be moved straight to Accepted from any route (old accept function included);
--          it must first be resubmitted by Production (back to Submitted)
--        - Submitted -> Sent Back may not change quantity, date, issue, source, Item, Work Order, submitter or request key
--        - Sent Back -> Submitted (Production resubmission) and any change of quantity / date on a Submitted return raise
--          submission_version automatically
--        - an Accepted return stays fully locked, exactly as before
--
-- NO stock effect: Current, Reserved and Available Stock are not touched, no reservation is released and no Stock History event is
-- written. inventory_source_reserved_qty() only releases ACCEPTED returns, so a Sent Back return stays reserved against its original
-- Heat. wo_material_return_submit() counts every return of an issue (any status) as already committed, so the quantity also stays
-- protected from being returned again.
--
-- Locks: original issue row first, then the return row - the same order as Confirm Receipt (170), Production submission and Issue
-- correction. Send-back and Confirm Receipt therefore serialise and only one valid outcome succeeds.
--
-- Not changed: 158 / 168 / 169 / 170 functions, GRN receiving, Raw Material Testing, Work Orders, supplier returns.
-- NOT covered here: vendor dispatch. No saved vendor-dispatch record references a Stores issue / reservation yet (same boundary as
-- 169 / 170), so that check cannot be exercised until such a record exists.
-- NOT created here: Production's own correction / resubmission and cancellation. When built, they must lock the same return row, set
-- status back to 'Submitted' (the guard raises submission_version), and may only act on the states described above.

-- 1. Status value and columns --------------------------------------------------------------------------------------------------
DO $$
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
    CHECK (status IN ('Submitted', 'Sent Back for Correction', 'Accepted'));
END
$$;

ALTER TABLE public.inventory_material_returns ADD COLUMN IF NOT EXISTS submission_version integer NOT NULL DEFAULT 1;
ALTER TABLE public.inventory_material_returns ADD COLUMN IF NOT EXISTS send_back_reason   text;
ALTER TABLE public.inventory_material_returns ADD COLUMN IF NOT EXISTS sent_back_by       uuid;
ALTER TABLE public.inventory_material_returns ADD COLUMN IF NOT EXISTS sent_back_by_name  text;
ALTER TABLE public.inventory_material_returns ADD COLUMN IF NOT EXISTS sent_back_at       timestamptz;

-- 2. Read-only History ---------------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.stores_production_return_events (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  return_id          uuid NOT NULL REFERENCES public.inventory_material_returns (id),
  event_no           integer NOT NULL,
  event_type         text NOT NULL CHECK (event_type IN ('Sent Back for Correction')),
  previous_status    text NOT NULL,
  new_status         text NOT NULL,
  reason             text NOT NULL CHECK (btrim(reason) <> ''),
  return_qty         numeric(18,3) NOT NULL,
  return_date        timestamptz NOT NULL,
  submission_version integer NOT NULL,
  issue_id           uuid NOT NULL,
  stock_source_id    uuid NOT NULL,
  acted_by           uuid,
  acted_by_name      text,
  acted_at           timestamptz NOT NULL DEFAULT now(),
  request_key        text NOT NULL UNIQUE,
  UNIQUE (return_id, event_no)
);

CREATE INDEX IF NOT EXISTS idx_production_return_events_return ON public.stores_production_return_events (return_id, event_no);

ALTER TABLE public.stores_production_return_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_production_return_events" ON public.stores_production_return_events;
CREATE POLICY "auth_read_production_return_events" ON public.stores_production_return_events FOR SELECT TO authenticated USING (true);

CREATE OR REPLACE FUNCTION public.stores_production_return_events_readonly()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Production return History is read-only and cannot be edited or deleted.';
END;
$$;

DROP TRIGGER IF EXISTS trg_stores_production_return_events_readonly ON public.stores_production_return_events;
CREATE TRIGGER trg_stores_production_return_events_readonly
  BEFORE UPDATE OR DELETE ON public.stores_production_return_events
  FOR EACH ROW EXECUTE FUNCTION public.stores_production_return_events_readonly();

-- 3. Send back -----------------------------------------------------------------------------------------------------------------
-- Error codes at the start of the message: NOT_FOUND, STATUS, STALE, CONNECTION, REASON. Otherwise a plain message.
CREATE OR REPLACE FUNCTION public.stores_send_back_production_return(
  p_return_id            uuid,
  p_user_id              uuid,
  p_user_name            text,
  p_reason               text,
  p_request_key          text,
  p_expected_version     integer,
  p_expected_quantity    numeric,
  p_expected_return_date timestamptz
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_pre     public.inventory_material_returns%ROWTYPE;
  v_ret     public.inventory_material_returns%ROWTYPE;
  v_issue   public.inventory_material_issues%ROWTYPE;
  v_src     public.inventory_stock_sources%ROWTYPE;
  v_evt     public.stores_production_return_events%ROWTYPE;
  v_reason  text;
  v_at      timestamptz;
  v_no      integer;
  v_evt_id  uuid;
BEGIN
  IF p_return_id IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: The return was not identified. Nothing was changed.';
  END IF;
  IF btrim(coalesce(p_request_key, '')) = '' THEN
    RAISE EXCEPTION 'A request key is required to send a return back. Nothing was changed.';
  END IF;

  v_reason := btrim(coalesce(p_reason, ''));
  IF v_reason = '' THEN
    RAISE EXCEPTION 'REASON: A reason is required. Explain what Production must correct. Nothing was changed.';
  END IF;
  IF char_length(v_reason) > 1000 THEN
    RAISE EXCEPTION 'REASON: The reason is longer than 1000 characters. Nothing was changed.';
  END IF;

  IF p_expected_version IS NULL OR p_expected_quantity IS NULL OR p_expected_return_date IS NULL THEN
    RAISE EXCEPTION 'STALE: The entry shown in the popup could not be matched to the saved return. Reload and try again. Nothing was changed.';
  END IF;

  SELECT * INTO v_pre FROM public.inventory_material_returns WHERE id = p_return_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: This Production return was not found. Nothing was changed.';
  END IF;

  -- Lock order: original issue row, then the return (same as Confirm Receipt).
  SELECT * INTO v_issue FROM public.inventory_material_issues WHERE id = v_pre.issue_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONNECTION: The original material issue for this return could not be found. Nothing was changed.';
  END IF;

  SELECT * INTO v_ret FROM public.inventory_material_returns WHERE id = p_return_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: This Production return was not found. Nothing was changed.';
  END IF;

  -- Retry / double click / lost response: the same request key returns the saved result and adds nothing.
  SELECT * INTO v_evt FROM public.stores_production_return_events WHERE request_key = p_request_key;
  IF FOUND THEN
    IF v_evt.return_id <> v_ret.id THEN
      RAISE EXCEPTION 'STATUS: This request belongs to a different return. Nothing was changed.';
    END IF;
    RETURN jsonb_build_object(
      'already_sent_back', true, 'return_id', v_ret.id, 'status', v_ret.status, 'event_id', v_evt.id, 'event_no', v_evt.event_no,
      'reason', v_evt.reason, 'sent_back_by', v_evt.acted_by_name, 'sent_back_at', v_evt.acted_at
    );
  END IF;

  IF v_ret.status = 'Accepted' THEN
    RAISE EXCEPTION 'STATUS: This return has already been accepted by Stores, so it cannot be sent back. Nothing was changed.';
  END IF;
  IF v_ret.status = 'Sent Back for Correction' THEN
    RAISE EXCEPTION 'STATUS: This return has already been sent back for correction. Nothing was changed.';
  END IF;
  IF v_ret.status <> 'Submitted' THEN
    RAISE EXCEPTION 'STATUS: This return is %, not Awaiting Stores, so it cannot be sent back. Nothing was changed.', v_ret.status;
  END IF;

  -- The popup must still describe the same saved submission.
  IF v_ret.submission_version <> p_expected_version
     OR round(v_ret.quantity, 3) <> round(p_expected_quantity, 3)
     OR v_ret.submitted_at <> p_expected_return_date THEN
    RAISE EXCEPTION 'STALE: This return has changed since the popup was opened (a newer submission or different quantity / date). Reload and review it before sending it back. Nothing was changed.';
  END IF;

  -- Saved return -> original issue -> source -> Item connections must agree.
  IF v_ret.issue_id IS DISTINCT FROM v_issue.id
     OR v_ret.inventory_item_id IS DISTINCT FROM v_issue.inventory_item_id
     OR v_ret.stock_source_id   IS DISTINCT FROM v_issue.stock_source_id
     OR v_ret.work_order_id     IS DISTINCT FROM v_issue.work_order_id THEN
    RAISE EXCEPTION 'CONNECTION: The return does not match its original issue (Item, Heat source or Work Order). Nothing was changed.';
  END IF;

  SELECT * INTO v_src FROM public.inventory_stock_sources WHERE id = v_ret.stock_source_id;
  IF NOT FOUND OR v_src.inventory_item_id IS DISTINCT FROM v_ret.inventory_item_id THEN
    RAISE EXCEPTION 'CONNECTION: The original Heat source for this return could not be matched to its Item. Nothing was changed.';
  END IF;

  v_at := now();
  SELECT coalesce(max(event_no), 0) + 1 INTO v_no FROM public.stores_production_return_events WHERE return_id = v_ret.id;

  UPDATE public.inventory_material_returns
     SET status = 'Sent Back for Correction',
         send_back_reason = v_reason,
         sent_back_by = p_user_id,
         sent_back_by_name = p_user_name,
         sent_back_at = v_at
   WHERE id = v_ret.id;

  INSERT INTO public.stores_production_return_events (
    return_id, event_no, event_type, previous_status, new_status, reason, return_qty, return_date, submission_version,
    issue_id, stock_source_id, acted_by, acted_by_name, acted_at, request_key
  ) VALUES (
    v_ret.id, v_no, 'Sent Back for Correction', 'Submitted', 'Sent Back for Correction', v_reason, v_ret.quantity, v_ret.submitted_at,
    v_ret.submission_version, v_ret.issue_id, v_ret.stock_source_id, p_user_id, p_user_name, v_at, p_request_key
  ) RETURNING id INTO v_evt_id;

  -- Deliberately no inventory_items / stock source / Stock History change here.
  RETURN jsonb_build_object(
    'already_sent_back', false, 'return_id', v_ret.id, 'status', 'Sent Back for Correction', 'event_id', v_evt_id, 'event_no', v_no,
    'reason', v_reason, 'sent_back_by', p_user_name, 'sent_back_at', v_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.stores_send_back_production_return(uuid, uuid, text, text, text, integer, numeric, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.stores_send_back_production_return(uuid, uuid, text, text, text, integer, numeric, timestamptz) TO service_role;

-- 4. Guard: same rules as 170, plus the sent-back rules ------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.inventory_material_returns_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'Accepted' THEN
      RAISE EXCEPTION 'An accepted return is locked and cannot be deleted.';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status = 'Accepted' THEN
    RAISE EXCEPTION 'An accepted return is locked and cannot be edited, cancelled, sent back, reconfirmed or reopened.';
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

  -- Production resubmission, or any change to a pending return's quantity / date, is a NEW submission.
  IF NEW.status = 'Submitted'
     AND (OLD.status = 'Sent Back for Correction' OR (OLD.quantity, OLD.submitted_at) IS DISTINCT FROM (NEW.quantity, NEW.submitted_at)) THEN
    NEW.submission_version := OLD.submission_version + 1;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_inventory_material_returns_guard ON public.inventory_material_returns;
CREATE TRIGGER trg_inventory_material_returns_guard
  BEFORE UPDATE OR DELETE ON public.inventory_material_returns
  FOR EACH ROW EXECUTE FUNCTION public.inventory_material_returns_guard();
