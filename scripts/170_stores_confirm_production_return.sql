-- 170: Stores -> Raw Material Receiving -> Returns from Production -> Confirm Receipt.
-- Run manually in the Supabase SQL editor. Safe to re-run. Run AFTER 158 (and 168 / 169).
--
-- What this adds (additive; nothing is dropped, no existing function is changed):
--   1. stores_accept_production_return()   ONE locked transaction that, for ONE saved Production return, rechecks and saves together:
--                                            - the return becomes 'Accepted' with the accepting user and ACTUAL acceptance time
--                                            - the reservation held against the ORIGINAL Heat source is released once:
--                                                Item Reserved Stock down by the Return Qty, Available Stock up by the same quantity,
--                                                Current Stock unchanged. The per-Heat Reserved / Available figures are calculated from
--                                                Accepted returns (inventory_source_reserved_qty), so the same status change releases the
--                                                original Heat only; sibling Heats and other GRNs are untouched
--                                            - the linked Stock History event (read from the same Accepted row by the Stock History API:
--                                                Current change 0, Reserved decrease, Available increase, Stock Date = saved Return Date,
--                                                Recorded At / By = the actual acceptance time / user)
--                                          or nothing at all. No quantity or date is read from the caller: the saved return decides.
--   2. Eligibility rechecked inside the lock:
--        - the return is still 'Submitted' (Awaiting Stores); an already Accepted return returns its saved result and posts nothing
--        - return -> original issue -> source -> Item connections agree (same issue, Item, Heat source and Work Order)
--        - Return Qty is positive and fits the original issue after earlier ACCEPTED returns and OTHER pending returns
--          (the selected return is counted once, not against itself), in the issue's own UOM; no conversion
--        - the Item and source still hold at least that much Reserved, so Reserved can never go negative
--        - NO Job Order, processing start or Work Order completion is required
--   3. Lock-down trigger on inventory_material_returns: an Accepted return can never be updated or deleted again (no edit, date-only
--      correction, cancel, send-back, reopen or reconfirm - from any route). A Submitted return may only move to Accepted with its
--      quantity, date, issue, source, Item and Work Order unchanged.
--
-- Concurrency: the original issue row is locked first (the same row Production return submission and Issue correction lock), then the
-- return row, then the Item row. Two simultaneous confirmations serialise; the second sees 'Accepted' and returns the saved result.
--
-- Not changed: Confirm Issue & Reserve (168), Correct Issue (169), wo_material_return_submit / wo_material_return_accept (158),
-- supplier returns (166 / 167), GRN receiving, Raw Material Testing, Work Order tables / status flow, stock receipt rows.
-- Status values stay 'Submitted' / 'Accepted' (158 CHECK). Send-back and cancellation are separate features and are not created here;
-- when they are added they must lock the same return row and may only act on a 'Submitted' return.
-- NOT covered here: vendor dispatch. No saved vendor-dispatch record references a Stores issue / reservation row yet (same boundary as
-- script 169), so v_dispatched below is a fixed 0 placeholder. When such a record exists it must be added there; until then the
-- "pending quantity is protected against vendor dispatch" check cannot be exercised.

-- 1. Accept ------------------------------------------------------------------------------------------------------------------
-- Error codes at the start of the message: NOT_FOUND, STATUS, CONNECTION, QUANTITY. Otherwise a plain message.
CREATE OR REPLACE FUNCTION public.stores_accept_production_return(
  p_return_id uuid,
  p_user_id   uuid,
  p_user_name text
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_pre         public.inventory_material_returns%ROWTYPE;
  v_ret         public.inventory_material_returns%ROWTYPE;
  v_issue       public.inventory_material_issues%ROWTYPE;
  v_src         public.inventory_stock_sources%ROWTYPE;
  v_cur         numeric;
  v_res         numeric;
  v_new_res     numeric;
  v_other       numeric;
  v_dispatched  numeric := 0;
  v_returnable  numeric;
  v_src_res     numeric;
  v_qty         numeric;
  v_at          timestamptz;
BEGIN
  IF p_return_id IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: The return was not identified. Nothing was changed.';
  END IF;

  SELECT * INTO v_pre FROM public.inventory_material_returns WHERE id = p_return_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: This Production return was not found. Nothing was changed.';
  END IF;

  -- Lock order: original issue row, then the return, then the Item. Production submit and Issue correction lock the issue row too.
  SELECT * INTO v_issue FROM public.inventory_material_issues WHERE id = v_pre.issue_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONNECTION: The original material issue for this return could not be found. Nothing was changed.';
  END IF;

  SELECT * INTO v_ret FROM public.inventory_material_returns WHERE id = p_return_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: This Production return was not found. Nothing was changed.';
  END IF;

  -- A retry, a double click or a second Stores user: return the saved result, post nothing.
  IF v_ret.status = 'Accepted' THEN
    RETURN jsonb_build_object(
      'already_accepted', true, 'return_id', v_ret.id, 'status', 'Accepted', 'quantity', v_ret.quantity,
      'accepted_by', v_ret.accepted_by_name, 'accepted_at', v_ret.accepted_at
    );
  END IF;
  IF v_ret.status <> 'Submitted' THEN
    RAISE EXCEPTION 'STATUS: This return is %, not Awaiting Stores, so it cannot be confirmed. Nothing was changed.', v_ret.status;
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

  v_qty := v_ret.quantity;
  IF v_qty IS NULL OR v_qty <= 0 THEN
    RAISE EXCEPTION 'QUANTITY: The saved Return Qty is not a positive quantity. Nothing was changed.';
  END IF;

  -- Returnable quantity of the original issue, in the issue's own UOM. The selected return is excluded here, so it counts once.
  SELECT coalesce(sum(r.quantity), 0) INTO v_other
    FROM public.inventory_material_returns r
   WHERE r.issue_id = v_issue.id AND r.id <> v_ret.id;

  -- Vendor dispatch boundary: no saved vendor-dispatch record references this issue yet (see header). Fixed 0, not an assumption
  -- about a read that failed.
  v_returnable := v_issue.quantity - v_other - v_dispatched;
  IF round(v_qty, 3) > round(v_returnable, 3) THEN
    RAISE EXCEPTION 'QUANTITY: Return Qty % is more than the % still returnable from the original issue (issued %, other returns %). Nothing was changed.',
      round(v_qty, 3), round(greatest(v_returnable, 0), 3), round(v_issue.quantity, 3), round(v_other, 3);
  END IF;

  SELECT coalesce(current_stock, 0), coalesce(reserved_stock, 0)
    INTO v_cur, v_res
    FROM public.inventory_items
   WHERE id = v_ret.inventory_item_id
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONNECTION: The inventory Item for this return could not be found. Nothing was changed.';
  END IF;

  -- This return is still Submitted, so it is still counted in the source reservation; releasing it must not take it below zero.
  v_src_res := public.inventory_source_reserved_qty(v_src.id);
  IF round(v_src_res, 3) < round(v_qty, 3) OR round(v_res, 3) < round(v_qty, 3) THEN
    RAISE EXCEPTION 'QUANTITY: Reserved stock (Heat %, Item %) is less than the Return Qty %, so it cannot be released. Nothing was changed.',
      round(v_src_res, 3), round(v_res, 3), round(v_qty, 3);
  END IF;

  v_at := now();
  v_new_res := v_res - v_qty;

  UPDATE public.inventory_material_returns
     SET status = 'Accepted', accepted_by = p_user_id, accepted_by_name = p_user_name, accepted_at = v_at
   WHERE id = v_ret.id;

  UPDATE public.inventory_items
     SET reserved_stock  = v_new_res,
         available_stock = greatest(0, v_cur - v_new_res)
   WHERE id = v_ret.inventory_item_id;

  RETURN jsonb_build_object(
    'already_accepted', false, 'return_id', v_ret.id, 'status', 'Accepted', 'quantity', v_qty,
    'accepted_by', p_user_name, 'accepted_at', v_at,
    'current_stock', v_cur, 'reserved_stock', v_new_res, 'available_stock', v_cur - v_new_res
  );
END;
$$;

REVOKE ALL ON FUNCTION public.stores_accept_production_return(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.stores_accept_production_return(uuid, uuid, text) TO service_role;

-- 2. Accepted returns are locked ---------------------------------------------------------------------------------------------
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

  IF NEW.status = 'Accepted' THEN
    IF (OLD.issue_id, OLD.inventory_item_id, OLD.stock_source_id, OLD.work_order_id, OLD.quantity, OLD.submitted_at, OLD.submitted_by, OLD.request_key)
       IS DISTINCT FROM
       (NEW.issue_id, NEW.inventory_item_id, NEW.stock_source_id, NEW.work_order_id, NEW.quantity, NEW.submitted_at, NEW.submitted_by, NEW.request_key) THEN
      RAISE EXCEPTION 'A return cannot be accepted with a changed quantity, date, issue or source.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_inventory_material_returns_guard ON public.inventory_material_returns;
CREATE TRIGGER trg_inventory_material_returns_guard
  BEFORE UPDATE OR DELETE ON public.inventory_material_returns
  FOR EACH ROW EXECUTE FUNCTION public.inventory_material_returns_guard();
