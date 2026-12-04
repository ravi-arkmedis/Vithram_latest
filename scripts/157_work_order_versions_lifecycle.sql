-- 157: Work Order shared form — saved versions (amendments) and Hold / Cancel lifecycle details.
-- Run this manually in the Supabase SQL editor AFTER 155 and 156. It is safe to run more than once
-- and does not change or remove any existing column, row or table.

-- 1. Current amendment number (the original released WO is Amendment 0) and lifecycle reasons.
ALTER TABLE public.work_orders
  ADD COLUMN IF NOT EXISTS amendment_no  integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS hold_reason   text,
  ADD COLUMN IF NOT EXISTS held_at       timestamptz,
  ADD COLUMN IF NOT EXISTS held_by       uuid,
  ADD COLUMN IF NOT EXISTS cancel_reason text,
  ADD COLUMN IF NOT EXISTS cancelled_at  timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_by  uuid;

-- 2. Superseded versions. Each row is the full saved Work Order exactly as it was
--    before the amendment that replaced it (so Amendment N stays readable forever).
CREATE TABLE IF NOT EXISTS public.work_order_versions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wo_id         uuid NOT NULL REFERENCES public.work_orders(id),
  amendment_no  integer NOT NULL,
  snapshot      jsonb NOT NULL,
  superseded_at timestamptz NOT NULL DEFAULT now(),
  superseded_by uuid,
  reason        text,
  UNIQUE (wo_id, amendment_no)
);

CREATE INDEX IF NOT EXISTS idx_wo_versions_wo_id
  ON public.work_order_versions (wo_id, amendment_no);

CREATE OR REPLACE FUNCTION public.block_wo_version_changes()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Work order versions are read-only';
END;
$$;

DROP TRIGGER IF EXISTS trg_wo_versions_readonly ON public.work_order_versions;
CREATE TRIGGER trg_wo_versions_readonly
  BEFORE UPDATE OR DELETE ON public.work_order_versions
  FOR EACH ROW EXECUTE FUNCTION public.block_wo_version_changes();

ALTER TABLE public.work_order_versions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_wo_versions" ON public.work_order_versions;
CREATE POLICY "auth_read_wo_versions"
  ON public.work_order_versions FOR SELECT TO authenticated USING (true);

-- 3. Atomic "Save Amendment": snapshot the current version, apply the new values, bump the
--    amendment number, refresh linked Draft Job Orders and write the History event — all in
--    one transaction, so a failure leaves the Work Order, its version number and History untouched.
--    Called only by the server (service role) after it has validated the amendment boundary.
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
    planning_owner_id      = NULLIF(p_patch->>'planning_owner_id', '')::uuid,
    production_owner_id    = NULLIF(p_patch->>'production_owner_id', '')::uuid,
    planned_start_date     = NULLIF(p_patch->>'planned_start_date', '')::date,
    target_completion_date = NULLIF(p_patch->>'target_completion_date', '')::date,
    attachments            = COALESCE(p_patch->'attachments', attachments),
    amendment_no           = new_no,
    updated_by             = p_user_id
  WHERE id = p_wo_id;

  -- Linked Draft Job Orders inherit the amended WO-owned component details automatically.
  -- JO-owned vendor, quantity and selected operation are never overwritten here; an operation
  -- that no longer exists is rejected when the Job Order is released.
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
