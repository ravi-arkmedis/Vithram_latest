-- 193: Work Order Operations - Close Without Replacement (Completed - Short Closed).
-- Run manually in the Supabase SQL editor. Safe to re-run. Run AFTER 190 and 191.
--
-- Additive, except one function that is re-declared with the same signature and the same columns:
--   1. work_orders gets five NULLABLE / defaulted columns that remember a Short Closed Work Order.
--      An ordinary Work Order keeps short_closed = false and behaves exactly as before.
--   2. wo_replacement_closures: one row per replacement need that was closed without replacement
--      (original JO, rejected GRN / GRN Item line, quantity, reason, user, time). One row per GRN Item line, ever.
--   3. jo_replacement_needs(): same signature and columns as in script 190, plus one extra condition - a need that
--      has been closed without replacement is no longer listed. That is what stops a further replacement JO / material
--      request from being created for it.
--   4. BEFORE INSERT/UPDATE trigger on job_orders: a replacement JO can never be created or sent against a closed need,
--      even from a stale open screen.
--   5. BEFORE UPDATE trigger on grn_line_items: the Rejected / Non-reusable quantity of a closed need cannot be lowered
--      afterwards (the QC and Accounts history stays as it was).
--   6. wo_close_without_replacement(): ONE locked transaction that rechecks everything and closes the Work Order.
--
-- Not changed: jo_release_and_send(), jo_release_and_send_guarded(), jo_cancel_sent(), the QC save function, GRN,
-- Stores issue / return functions, WO additional material functions (189). No stock is posted, no issued material is
-- returned and no demand is created by this script.

-- 1. Short Closed marker on the Work Order ---------------------------------------------------------------------------
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS short_closed        boolean NOT NULL DEFAULT false;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS closed_short_qty    numeric(14,3);
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS short_closed_reason text;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS short_closed_at     timestamptz;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS short_closed_by     uuid;

-- 2. Closed needs ------------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.wo_replacement_closures (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id     uuid NOT NULL,
  grn_line_item_id  uuid NOT NULL,
  grn_id            uuid,
  grn_number        text,
  source_jo_id      uuid,
  source_jo_number  text,
  component_code    text,
  component_name    text,
  uom               text,
  qty               numeric(14,3) NOT NULL CHECK (qty > 0),
  reason            text NOT NULL,
  closed_at         timestamptz NOT NULL DEFAULT now(),
  closed_by         uuid
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_wo_replacement_closure_line ON public.wo_replacement_closures (grn_line_item_id);
CREATE INDEX IF NOT EXISTS idx_wo_replacement_closure_wo         ON public.wo_replacement_closures (work_order_id);
ALTER TABLE public.wo_replacement_closures ENABLE ROW LEVEL SECURITY;

-- 3. Outstanding needs: closed ones are no longer outstanding ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.jo_replacement_needs(p_work_order_id uuid)
RETURNS TABLE (
  grn_line_item_id  uuid,
  grn_id            uuid,
  grn_number        text,
  source_jo_id      uuid,
  source_jo_number  text,
  inventory_item_id uuid,
  component_code    text,
  component_name    text,
  uom               text,
  non_reusable_qty  numeric,
  existing_jo_id    uuid,
  existing_jo_number text
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT li.id, g.id, g.grn_number, j.id, j.jo_number, j.inventory_item_id, j.component_code, j.component_name, j.uom,
         li.non_reusable_qty, rj.id, rj.jo_number
    FROM public.grn_line_items li
    JOIN public.grn g ON g.id = li.grn_id
    JOIN public.job_orders j ON j.id = g.source_id
    LEFT JOIN public.job_orders rj
      ON rj.replacement_grn_line_item_id = li.id AND lower(btrim(coalesce(rj.status, ''))) <> 'cancelled'
   WHERE g.source_type = 'JO'
     AND g.status <> 'Draft'
     AND li.qc_required IS TRUE
     AND j.work_order_id = p_work_order_id
     AND coalesce(li.non_reusable_qty, 0) > 0
     AND (rj.id IS NULL OR rj.sent_date IS NULL)
     AND NOT EXISTS (SELECT 1 FROM public.wo_replacement_closures c WHERE c.grn_line_item_id = li.id)
   ORDER BY g.created_at, li.created_at, li.id;
$$;

REVOKE ALL ON FUNCTION public.jo_replacement_needs(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.jo_replacement_needs(uuid) TO service_role;

-- 4. No replacement JO against a closed need ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.jo_block_closed_replacement()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.replacement_grn_line_item_id IS NOT NULL
     AND lower(btrim(coalesce(NEW.status, ''))) <> 'cancelled'
     AND EXISTS (SELECT 1 FROM public.wo_replacement_closures c WHERE c.grn_line_item_id = NEW.replacement_grn_line_item_id) THEN
    RAISE EXCEPTION 'This replacement need was closed without replacement. No replacement Job Order can be created or sent for it.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_jo_block_closed_replacement ON public.job_orders;
CREATE TRIGGER trg_jo_block_closed_replacement
  BEFORE INSERT OR UPDATE ON public.job_orders
  FOR EACH ROW
  WHEN (NEW.replacement_grn_line_item_id IS NOT NULL)
  EXECUTE FUNCTION public.jo_block_closed_replacement();

-- 5. Closed need: QC evidence cannot be lowered -----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.grn_line_protect_closed_need()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF (coalesce(NEW.non_reusable_qty, 0) < coalesce(OLD.non_reusable_qty, 0)
      OR coalesce(NEW.rejected_qty, 0) < coalesce(OLD.rejected_qty, 0))
     AND EXISTS (SELECT 1 FROM public.wo_replacement_closures c WHERE c.grn_line_item_id = OLD.id) THEN
    RAISE EXCEPTION 'This receipt line belongs to a Work Order that was closed without replacement. Its Rejected / Non-reusable quantity can no longer be reduced.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_grn_line_protect_closed_need ON public.grn_line_items;
CREATE TRIGGER trg_grn_line_protect_closed_need
  BEFORE UPDATE ON public.grn_line_items
  FOR EACH ROW
  EXECUTE FUNCTION public.grn_line_protect_closed_need();

-- 6. Close Without Replacement ----------------------------------------------------------------------------------------
-- p_expected_lines: [{ "grn_line_item_id": "<uuid>", "qty": 4 }, ...] - the needs the user saw on the confirmation.
-- p_completed_qty : the actual Completed Qty the application derived (final-operation good output).
CREATE OR REPLACE FUNCTION public.wo_close_without_replacement(
  p_wo_id           uuid,
  p_user_id         uuid,
  p_reason          text,
  p_expected_status text,
  p_completed_qty   numeric,
  p_expected_lines  jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_wo        public.work_orders%ROWTYPE;
  v_now       timestamptz := now();
  v_exp_cnt   integer;
  v_act_cnt   integer;
  v_mismatch  integer;
  v_live      integer;
  v_req       bigint := 0;
  v_sum       numeric;
  v_need_sum  numeric;
  v_short     numeric;
  v_closed    integer := 0;
BEGIN
  IF nullif(btrim(coalesce(p_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Enter the Reason. Nothing was closed.';
  END IF;
  IF p_expected_lines IS NULL OR jsonb_typeof(p_expected_lines) <> 'array' OR jsonb_array_length(p_expected_lines) = 0 THEN
    RAISE EXCEPTION 'There is no outstanding replacement need to close. Nothing was closed.';
  END IF;

  SELECT * INTO v_wo FROM public.work_orders WHERE id = p_wo_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The Work Order was not found. Nothing was closed.';
  END IF;
  IF coalesce(v_wo.short_closed, false) THEN
    RAISE EXCEPTION 'This Work Order has already been closed without replacement. Nothing was changed.';
  END IF;
  IF lower(btrim(coalesce(v_wo.status, ''))) IS DISTINCT FROM lower(btrim(coalesce(p_expected_status, ''))) THEN
    RAISE EXCEPTION 'The Work Order status changed to % after the confirmation was opened. Reopen it and try again. Nothing was closed.', coalesce(v_wo.status, 'unknown');
  END IF;
  IF lower(btrim(coalesce(v_wo.status, ''))) NOT IN ('released', 'in process', 'qc inspection', 'work in progress') THEN
    RAISE EXCEPTION 'Only an open Work Order can be closed without replacement (this one is %). Nothing was closed.', coalesce(v_wo.status, 'not open');
  END IF;

  -- Lock the rejected QC lines in a fixed order: a competing QC save waits here.
  PERFORM 1
     FROM public.grn_line_items
    WHERE id IN (SELECT (e->>'grn_line_item_id')::uuid FROM jsonb_array_elements(p_expected_lines) e)
    ORDER BY id
      FOR UPDATE;

  -- The needs must be exactly the ones the user confirmed.
  SELECT count(*) INTO v_exp_cnt FROM jsonb_array_elements(p_expected_lines);
  SELECT count(*), coalesce(sum(n.non_reusable_qty), 0), count(n.existing_jo_id)
    INTO v_act_cnt, v_need_sum, v_live
    FROM public.jo_replacement_needs(p_wo_id) n;
  SELECT count(*) INTO v_mismatch
    FROM jsonb_array_elements(p_expected_lines) e
   WHERE NOT EXISTS (
     SELECT 1 FROM public.jo_replacement_needs(p_wo_id) n
      WHERE n.grn_line_item_id = (e->>'grn_line_item_id')::uuid
        AND round(n.non_reusable_qty, 3) = round((e->>'qty')::numeric, 3)
   );
  IF v_exp_cnt <> v_act_cnt OR v_mismatch > 0 THEN
    RAISE EXCEPTION 'The outstanding replacement needs changed after the confirmation was opened. Reopen it and try again. Nothing was closed.';
  END IF;
  IF v_live > 0 THEN
    RAISE EXCEPTION 'A replacement Job Order already exists for one of these needs. Cancel it first, or send it. Nothing was closed.';
  END IF;

  IF to_regclass('public.wo_additional_material_requests') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM public.wo_additional_material_requests
              WHERE work_order_id = $1 AND purpose = ''Replacement'' AND status IN (''Pending'', ''Issued'')'
       INTO v_req USING p_wo_id;
    IF v_req > 0 THEN
      RAISE EXCEPTION 'A replacement material request is still active for this Work Order. Nothing was closed.';
    END IF;
  END IF;

  -- Nothing may remain Pending QC.
  SELECT coalesce(sum(greatest(0, coalesce(l.received_qty, 0) - coalesce(l.accepted_qty, 0) - coalesce(l.rejected_qty, 0))), 0)
    INTO v_sum
    FROM public.grn g
    JOIN public.job_orders j ON j.id = g.source_id
    JOIN public.grn_line_items l ON l.grn_id = g.id
   WHERE g.source_type = 'JO' AND g.status <> 'Draft' AND j.work_order_id = p_wo_id AND l.qc_required IS TRUE;
  IF v_sum > 0 THEN
    RAISE EXCEPTION 'Quantity is still waiting for QC. Nothing was closed.';
  END IF;

  -- Nothing may remain in Rework Pending.
  SELECT coalesce(sum(greatest(0, coalesce(l.rework_qty, 0) - coalesce(l.rework_sent_qty, 0))), 0)
    INTO v_sum
    FROM public.grn g
    JOIN public.job_orders j ON j.id = g.source_id
    JOIN public.grn_line_items l ON l.grn_id = g.id
   WHERE g.source_type = 'JO' AND g.status <> 'Draft' AND j.work_order_id = p_wo_id
     AND l.qc_required IS TRUE AND coalesce(l.inspection_status, 'Pending') <> 'Pending';
  IF v_sum > 0 THEN
    RAISE EXCEPTION 'Rework quantity is still waiting to be sent. Nothing was closed.';
  END IF;

  -- Nothing may remain At Vendor (original sending).
  SELECT coalesce(sum(greatest(0, e.qty - coalesce((
           SELECT sum(l.received_qty)
             FROM public.grn g
             JOIN public.grn_line_items l ON l.grn_id = g.id
            WHERE g.source_type = 'JO' AND g.source_id = j.id AND g.status <> 'Draft'
              AND nullif(btrim(coalesce(g.rework_reference, '')), '') IS NULL
         ), 0))), 0)
    INTO v_sum
    FROM public.job_orders j
    JOIN public.job_order_send_entries e ON e.job_order_id = j.id AND e.status = 'Active'
   WHERE j.work_order_id = p_wo_id
     AND j.sent_date IS NOT NULL
     AND lower(btrim(coalesce(j.status, ''))) <> 'cancelled';
  IF v_sum > 0 THEN
    RAISE EXCEPTION 'Quantity is still at the vendor. Nothing was closed.';
  END IF;

  -- Nothing may remain At Vendor (rework sending).
  SELECT coalesce(sum(greatest(0,
           coalesce((SELECT sum(l.rework_sent_qty) FROM public.grn g JOIN public.grn_line_items l ON l.grn_id = g.id
                      WHERE g.source_type = 'JO' AND g.source_id = j.id AND g.status <> 'Draft'), 0)
         - coalesce((SELECT sum(l.received_qty) FROM public.grn g JOIN public.grn_line_items l ON l.grn_id = g.id
                      WHERE g.source_type = 'JO' AND g.source_id = j.id AND g.status <> 'Draft'
                        AND nullif(btrim(coalesce(g.rework_reference, '')), '') IS NOT NULL), 0))), 0)
    INTO v_sum
    FROM public.job_orders j
   WHERE j.work_order_id = p_wo_id
     AND j.sent_date IS NOT NULL
     AND lower(btrim(coalesce(j.status, ''))) <> 'cancelled';
  IF v_sum > 0 THEN
    RAISE EXCEPTION 'Rework quantity is still at the vendor. Nothing was closed.';
  END IF;

  -- Nothing may remain Ready for Next Process.
  SELECT coalesce(sum(s.available_qty), 0) INTO v_sum FROM public.jo_later_op_sources(p_wo_id, NULL) s;
  IF v_sum > 0 THEN
    RAISE EXCEPTION 'Accepted quantity is still waiting for the next operation. Nothing was closed.';
  END IF;

  -- The remaining shortfall must be exactly the outstanding replacement need - not ordinary unstarted work.
  v_short := round(coalesce(v_wo.work_order_qty, 0) - coalesce(p_completed_qty, 0), 3);
  IF v_short <= 0 OR round(v_need_sum, 3) <> v_short THEN
    RAISE EXCEPTION 'The shortfall (%) is not only the outstanding replacement quantity (%). Nothing was closed.', v_short, round(v_need_sum, 3);
  END IF;

  INSERT INTO public.wo_replacement_closures (
    work_order_id, grn_line_item_id, grn_id, grn_number, source_jo_id, source_jo_number,
    component_code, component_name, uom, qty, reason, closed_at, closed_by
  )
  SELECT p_wo_id, n.grn_line_item_id, n.grn_id, n.grn_number, n.source_jo_id, n.source_jo_number,
         n.component_code, n.component_name, n.uom, round(n.non_reusable_qty, 3), btrim(p_reason), v_now, p_user_id
    FROM public.jo_replacement_needs(p_wo_id) n;
  GET DIAGNOSTICS v_closed = ROW_COUNT;

  UPDATE public.work_orders
     SET status             = 'Completed',
         completed_qty      = p_completed_qty,
         short_closed       = true,
         closed_short_qty   = v_short,
         short_closed_reason = btrim(p_reason),
         short_closed_at    = v_now,
         short_closed_by    = p_user_id
   WHERE id = p_wo_id;

  RETURN jsonb_build_object('closed_needs', v_closed, 'closed_short_qty', v_short, 'closed_at', v_now);
END;
$$;

REVOKE ALL ON FUNCTION public.wo_close_without_replacement(uuid, uuid, text, text, numeric, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.wo_close_without_replacement(uuid, uuid, text, text, numeric, jsonb) TO service_role;
