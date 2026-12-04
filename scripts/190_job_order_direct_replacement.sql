-- 190: Job Orders - direct Replacement JO creation (source link, send guard, QC protection).
-- Run manually in the Supabase SQL editor. Safe to re-run. Run AFTER 182, 184, 188 and 189.
--
-- Everything here is additive. No existing table, column, function, view or trigger is changed:
--   1. job_orders gets five NULLABLE columns that remember which rejected receipt line a replacement JO is for.
--      An ordinary JO keeps all of them NULL and behaves exactly as before.
--   2. One live (non-Cancelled) JO per replacement source: a unique partial index.
--   3. jo_replacement_needs(work_order_id): the outstanding non-reusable QC needs of a Work Order. A need whose
--      replacement JO has actually been sent is no longer listed; a need that already has a Draft is listed with
--      that Draft so the screen can reopen it instead of creating a duplicate.
--   4. jo_release_and_send_guarded(jo, user): the one Release & Send entry used by the app. For an ordinary JO it
--      simply calls the existing jo_release_and_send(). For a replacement JO it first locks the rejected QC line and
--      rechecks, in the SAME transaction, that the need still exists, the JO still covers its full current quantity at
--      the first operation, and the new linked Stores issue is present - then calls jo_release_and_send(), which keeps
--      doing all existing stock / duplicate-send checks.
--   5. A BEFORE UPDATE trigger on grn_line_items: once a replacement JO has actually been sent, ordinary QC editing
--      (including a stale open form) cannot reduce Rejected Qty or Non-reusable Qty of the line it used.
--      Inspection of other Pending quantity is unaffected (those updates do not lower these two values).
--
-- Not changed: jo_release_and_send(), jo_cancel_sent(), the QC save function, GRN functions, Stores issue / return
-- functions, WO additional material functions (189), the rework sending tables (188).

-- 1. Replacement link on the Job Order --------------------------------------------------------------------------------
ALTER TABLE public.job_orders ADD COLUMN IF NOT EXISTS replacement_grn_line_item_id uuid;
ALTER TABLE public.job_orders ADD COLUMN IF NOT EXISTS replacement_grn_id           uuid;
ALTER TABLE public.job_orders ADD COLUMN IF NOT EXISTS replacement_grn_number       text;
ALTER TABLE public.job_orders ADD COLUMN IF NOT EXISTS replacement_jo_number        text;
ALTER TABLE public.job_orders ADD COLUMN IF NOT EXISTS replacement_source_qty       numeric(14,3);

-- 2. One live replacement JO per rejected receipt line ------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS uq_job_orders_replacement_source
  ON public.job_orders (replacement_grn_line_item_id)
  WHERE replacement_grn_line_item_id IS NOT NULL AND lower(btrim(coalesce(status, ''))) <> 'cancelled';

-- 3. Outstanding replacement needs of a Work Order ----------------------------------------------------------------------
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
   ORDER BY g.created_at, li.created_at, li.id;
$$;

-- 4. Guarded Release & Send ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.jo_release_and_send_guarded(
  p_jo_id   uuid,
  p_user_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_jo       public.job_orders%ROWTYPE;
  v_li       public.grn_line_items%ROWTYPE;
  v_grn      public.grn%ROWTYPE;
  v_src_wo   uuid;
  v_first_op uuid;
  v_req      public.wo_additional_material_requests%ROWTYPE;
  v_rl       record;
  v_cnt      integer;
BEGIN
  SELECT * INTO v_jo FROM public.job_orders WHERE id = p_jo_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The Job Order was not found. Nothing was sent.';
  END IF;

  -- Ordinary JO, or a JO that has already left Draft (repeat click): the existing function decides.
  IF v_jo.replacement_grn_line_item_id IS NULL OR lower(btrim(coalesce(v_jo.status, 'draft'))) <> 'draft' THEN
    RETURN public.jo_release_and_send(p_jo_id, p_user_id);
  END IF;

  -- Lock the rejected QC line: a competing QC save or a competing send waits here.
  SELECT * INTO v_li FROM public.grn_line_items WHERE id = v_jo.replacement_grn_line_item_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The rejected receipt line this replacement is for no longer exists. Nothing was sent.';
  END IF;
  SELECT * INTO v_grn FROM public.grn WHERE id = v_li.grn_id;
  SELECT j.work_order_id INTO v_src_wo FROM public.job_orders j WHERE j.id = v_grn.source_id;
  IF v_grn.source_type IS DISTINCT FROM 'JO' OR v_grn.status = 'Draft'
     OR v_li.qc_required IS NOT TRUE OR v_src_wo IS DISTINCT FROM v_jo.work_order_id THEN
    RAISE EXCEPTION 'The replacement need this Job Order was created for no longer exists. Nothing was sent.';
  END IF;
  IF coalesce(v_li.non_reusable_qty, 0) <= 0 THEN
    RAISE EXCEPTION 'The QC result was corrected and there is no longer a non-reusable quantity to replace. Nothing was sent.';
  END IF;
  IF round(coalesce(v_jo.job_order_qty, 0), 3) <> round(v_li.non_reusable_qty, 3) THEN
    RAISE EXCEPTION 'The replacement quantity changed after a QC correction (now %). Review and save the Job Order again. Nothing was sent.',
      round(v_li.non_reusable_qty, 3);
  END IF;

  SELECT id INTO v_first_op FROM public.work_order_routing_operations
   WHERE work_order_id = v_jo.work_order_id ORDER BY seq_no ASC LIMIT 1;
  IF v_first_op IS NULL OR v_jo.work_order_operation_id IS DISTINCT FROM v_first_op THEN
    RAISE EXCEPTION 'A replacement Job Order must be for the first operation of the Work Order. Nothing was sent.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.job_orders o
     WHERE o.replacement_grn_line_item_id = v_jo.replacement_grn_line_item_id
       AND o.id <> v_jo.id AND o.sent_date IS NOT NULL
       AND lower(btrim(coalesce(o.status, ''))) <> 'cancelled'
  ) THEN
    RAISE EXCEPTION 'This rejection has already been used by another replacement Job Order. Nothing was sent.';
  END IF;

  -- The new Stores issue made against the Replacement request for this exact source.
  SELECT * INTO v_req FROM public.wo_additional_material_requests
   WHERE work_order_id = v_jo.work_order_id
     AND purpose = 'Replacement'
     AND replacement_grn_line_item_id = v_jo.replacement_grn_line_item_id
     AND status = 'Issued'
   LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Stores has not issued the new replacement material for this rejection yet. Nothing was sent.';
  END IF;

  -- No stray row: every saved material row must be a line of that new issue.
  IF EXISTS (
    SELECT 1 FROM public.job_order_materials m
      LEFT JOIN public.stores_wo_issue_lines l ON l.id = m.stores_issue_line_id
     WHERE m.job_order_id = v_jo.id
       AND (m.stores_issue_line_id IS NULL OR l.additional_request_id IS DISTINCT FROM v_req.id)
  ) THEN
    RAISE EXCEPTION 'The material on this Job Order is not the new issue made for this replacement. Review and save the Job Order again. Nothing was sent.';
  END IF;

  -- Every requested material is present exactly once, covering its required quantity in its own UOM.
  FOR v_rl IN SELECT * FROM public.wo_additional_material_request_lines WHERE request_id = v_req.id ORDER BY line_no LOOP
    SELECT count(*) INTO v_cnt
      FROM public.job_order_materials m
      JOIN public.stores_wo_issue_lines l ON l.id = m.stores_issue_line_id
     WHERE m.job_order_id = v_jo.id
       AND l.additional_request_id = v_req.id
       AND l.inventory_item_id = v_rl.inventory_item_id
       AND lower(btrim(coalesce(l.uom, ''))) = lower(btrim(v_rl.uom))
       AND round(l.issued_qty, 3) >= round(v_rl.qty, 3);
    IF v_cnt <> 1 THEN
      RAISE EXCEPTION 'The issued quantity of % is not present on this Job Order exactly once. Review and save the Job Order again. Nothing was sent.',
        coalesce(v_rl.item_code, 'a material');
    END IF;
  END LOOP;

  RETURN public.jo_release_and_send(p_jo_id, p_user_id);
END;
$$;

REVOKE ALL ON FUNCTION public.jo_replacement_needs(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.jo_release_and_send_guarded(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.jo_replacement_needs(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.jo_release_and_send_guarded(uuid, uuid) TO service_role;

-- 5. A sent replacement JO fixes the rejection it used ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.grn_line_protect_replacement_source()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF coalesce(NEW.non_reusable_qty, 0) < coalesce(OLD.non_reusable_qty, 0)
     OR coalesce(NEW.rejected_qty, 0) < coalesce(OLD.rejected_qty, 0) THEN
    IF EXISTS (
      SELECT 1 FROM public.job_orders j
       WHERE j.replacement_grn_line_item_id = OLD.id
         AND j.sent_date IS NOT NULL
         AND lower(btrim(coalesce(j.status, ''))) <> 'cancelled'
    ) THEN
      RAISE EXCEPTION '%: a replacement Job Order has already been sent for this rejection, so its Rejected / Non-reusable quantity cannot be reduced or reclassified. You can still inspect the remaining Pending QC quantity. Nothing was saved - reload and try again.',
        coalesce(OLD.item_code, 'This item');
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_grn_line_protect_replacement_source ON public.grn_line_items;
CREATE TRIGGER trg_grn_line_protect_replacement_source
  BEFORE UPDATE OF non_reusable_qty, rejected_qty ON public.grn_line_items
  FOR EACH ROW
  EXECUTE FUNCTION public.grn_line_protect_replacement_source();
