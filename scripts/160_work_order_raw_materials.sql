-- 160: Work Order Raw Materials plan (Section 8).
-- Run this manually in the Supabase SQL editor AFTER 157. It is safe to run more than once and
-- does not change or remove any existing column, row or table.
--
-- The plan is stored on the Work Order itself as a list of { inventory_item_id, item_code,
-- item_name, uom, planned_qty }. Keeping it on the same row means:
--   * every saved version already carries its own plan (amend_work_order snapshots the whole row,
--     so earlier amendments stay readable and are never a second Stores request);
--   * the Stores request is simply the CURRENT plan of a Released Work Order;
--   * saving a Draft or releasing a Work Order cannot touch stock, reservations or sources.
-- Available Stock is never stored; it is always read live from Inventory.

-- 1. The plan column. Existing Work Orders get an empty plan.
ALTER TABLE public.work_orders
  ADD COLUMN IF NOT EXISTS raw_materials jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 2. Save Amendment now also carries the material plan. This is the same function as in 157
--    with one extra line: raw_materials = COALESCE(p_patch->'raw_materials', raw_materials).
CREATE OR REPLACE FUNCTION public.amend_work_order(
  p_wo_id               uuid,
  p_expected_amendment  integer,
  p_patch               jsonb,
  p_reason              text,
  p_user_id             uuid,
  p_user_name           text,
  p_changes             jsonb,
  p_details             text
) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  w          public.work_orders%ROWTYPE;
  new_no     integer;
BEGIN
  SELECT * INTO w FROM public.work_orders WHERE id = p_wo_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'AMEND_NOT_FOUND';
  END IF;
  IF COALESCE(w.amendment_no, 0) <> p_expected_amendment THEN
    RAISE EXCEPTION 'AMEND_CONFLICT';
  END IF;

  new_no := COALESCE(w.amendment_no, 0) + 1;

  INSERT INTO public.work_order_versions (wo_id, amendment_no, snapshot, superseded_by, reason)
  VALUES (w.id, COALESCE(w.amendment_no, 0), to_jsonb(w), p_user_id, p_reason);

  UPDATE public.work_orders SET
    priority               = p_patch->>'priority',
    customer_order_no      = NULLIF(p_patch->>'customer_order_no', ''),
    customer_name          = NULLIF(p_patch->>'customer_name', ''),
    bom_line_no            = NULLIF(p_patch->>'bom_line_no', ''),
    inventory_item_id      = NULLIF(p_patch->>'inventory_item_id', '')::uuid,
    component_code         = NULLIF(p_patch->>'component_code', ''),
    component_name         = NULLIF(p_patch->>'component_name', ''),
    component_category     = NULLIF(p_patch->>'component_category', ''),
    uom                    = NULLIF(p_patch->>'uom', ''),
    qc_required            = COALESCE(NULLIF(p_patch->>'qc_required', ''), qc_required),
    available_qty          = (p_patch->>'available_qty')::numeric,
    shortage_qty           = (p_patch->>'shortage_qty')::numeric,
    work_order_qty         = (p_patch->>'work_order_qty')::numeric,
    routing_id             = NULLIF(p_patch->>'routing_id', '')::uuid,
    routing_code           = NULLIF(p_patch->>'routing_code', ''),
    routing_name           = NULLIF(p_patch->>'routing_name', ''),
    routing_revision       = NULLIF(p_patch->>'routing_revision', ''),
    total_operations       = (p_patch->>'total_operations')::integer,
    estimated_hours        = (p_patch->>'estimated_hours')::numeric,
    operations             = p_patch->'operations',
    raw_materials          = COALESCE(p_patch->'raw_materials', raw_materials),
    planning_owner_id      = NULLIF(p_patch->>'planning_owner_id', '')::uuid,
    production_owner_id    = NULLIF(p_patch->>'production_owner_id', '')::uuid,
    planned_start_date     = NULLIF(p_patch->>'planned_start_date', '')::date,
    target_completion_date = NULLIF(p_patch->>'target_completion_date', '')::date,
    attachments            = COALESCE(p_patch->'attachments', attachments),
    amendment_no           = new_no,
    updated_by             = p_user_id
  WHERE id = p_wo_id;

  UPDATE public.job_orders SET
    inventory_item_id  = NULLIF(p_patch->>'inventory_item_id', '')::uuid,
    component_code     = NULLIF(p_patch->>'component_code', ''),
    component_name     = NULLIF(p_patch->>'component_name', ''),
    component_category = NULLIF(p_patch->>'component_category', ''),
    uom                = NULLIF(p_patch->>'uom', '')
  WHERE work_order_id = p_wo_id
    AND lower(COALESCE(status, 'draft')) = 'draft';

  INSERT INTO public.work_order_history
    (wo_id, user_id, user_name, action, reason, details, amendment_no, amendment_ref, changes)
  VALUES
    (p_wo_id, p_user_id, p_user_name, 'Amended', p_reason, p_details, new_no,
     w.wo_number || '-A' || new_no, p_changes);

  RETURN new_no;
END;
$$;
