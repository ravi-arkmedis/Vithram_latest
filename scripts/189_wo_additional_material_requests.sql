-- 189: Work Order -> Additional Material Requests (Production asks, Stores issues, same Work Order, same heat).
-- Run manually in the Supabase SQL editor. Safe to re-run. Run AFTER 168, 169, 172-174, 182, 184.
--
-- What this adds (everything is additive; no existing table, function or view is replaced):
--   1. stores_wo_issue_lines.additional_request_id / additional_issue_date
--        Two NEW nullable columns. A line issued for an additional request is saved as one more line of the
--        Work Order's existing Stores issue, so the existing Return Unused Material process, the Job Order
--        material source and the Job Order Release & Send posting (script 182) all keep working on it unchanged.
--        Original lines keep NULL in both columns.
--   2. wo_additional_material_requests / _lines / _history
--        The separate WO-linked request (purpose, replacement link, material / extra Qty / UOM, reason, requester),
--        with a full history of edits, cancellation and the Stores issue.
--   3. wo_addl_outstanding_replacements(wo)      the non-reusable QC results of this Work Order's Job Order receipts
--                                                that no Pending / Issued request has used yet.
--   4. wo_addl_request_create / _edit / _cancel  locked, re-checked writes. No stock effect.
--   5. stores_confirm_wo_additional_issue()      ONE locked transaction: checks the request is still Pending, the heat
--                                                rule and every source, then reuses the existing
--                                                wo_material_issue_confirm() (Current unchanged, Reserved +qty).
--
-- Not changed: the original plan, the original Stores issue and its Correct Issue, Current / Available Stock rules,
-- returns, GRN, Job Orders, vendor dispatch, Work Order Qty.

-- 1. Marker columns on the existing issue lines -------------------------------------------------------------------
ALTER TABLE public.stores_wo_issue_lines ADD COLUMN IF NOT EXISTS additional_request_id uuid;
ALTER TABLE public.stores_wo_issue_lines ADD COLUMN IF NOT EXISTS additional_issue_date date;
CREATE INDEX IF NOT EXISTS idx_stores_wo_issue_lines_additional
  ON public.stores_wo_issue_lines (additional_request_id) WHERE additional_request_id IS NOT NULL;

-- 2. Requests -----------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.wo_additional_material_requests (
  id                          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id               uuid NOT NULL,
  wo_number                   text,
  request_no                  integer NOT NULL,
  purpose                     text NOT NULL CHECK (purpose IN ('Replacement', 'Original material insufficient')),
  replacement_grn_line_item_id uuid,
  replacement_grn_id          uuid,
  replacement_grn_number      text,
  replacement_jo_number       text,
  replacement_non_reusable_qty numeric(14,3),
  reason                      text NOT NULL,
  status                      text NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Issued', 'Cancelled')),
  version                     integer NOT NULL DEFAULT 1,
  request_key                 text NOT NULL UNIQUE,
  requested_by                uuid,
  requested_by_name           text,
  requested_at                timestamptz NOT NULL DEFAULT now(),
  issue_request_key           text UNIQUE,
  issue_date                  date,
  issued_by_name              text,
  issued_at                   timestamptz,
  UNIQUE (work_order_id, request_no)
);

-- One pending request per Work Order, and one live request per replacement need, even under simultaneous saves.
CREATE UNIQUE INDEX IF NOT EXISTS uq_wo_addl_requests_one_pending
  ON public.wo_additional_material_requests (work_order_id) WHERE status = 'Pending';
CREATE UNIQUE INDEX IF NOT EXISTS uq_wo_addl_requests_replacement_live
  ON public.wo_additional_material_requests (replacement_grn_line_item_id)
  WHERE replacement_grn_line_item_id IS NOT NULL AND status IN ('Pending', 'Issued');
CREATE INDEX IF NOT EXISTS idx_wo_addl_requests_wo ON public.wo_additional_material_requests (work_order_id);

CREATE TABLE IF NOT EXISTS public.wo_additional_material_request_lines (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id         uuid NOT NULL REFERENCES public.wo_additional_material_requests(id),
  line_no            integer NOT NULL,
  inventory_item_id  uuid NOT NULL,
  item_code          text,
  item_name          text,
  qty                numeric(18,3) NOT NULL CHECK (qty > 0),
  uom                text NOT NULL,
  UNIQUE (request_id, line_no)
);
CREATE INDEX IF NOT EXISTS idx_wo_addl_request_lines_req ON public.wo_additional_material_request_lines (request_id);

CREATE TABLE IF NOT EXISTS public.wo_additional_material_request_history (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id  uuid NOT NULL REFERENCES public.wo_additional_material_requests(id),
  action      text NOT NULL CHECK (action IN ('Requested', 'Edited', 'Cancelled', 'Issued')),
  reason      text,
  old_values  jsonb,
  new_values  jsonb,
  acted_by    uuid,
  acted_by_name text,
  acted_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_wo_addl_request_history_req ON public.wo_additional_material_request_history (request_id);

ALTER TABLE public.wo_additional_material_requests        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wo_additional_material_request_lines   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wo_additional_material_request_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_wo_addl_requests"  ON public.wo_additional_material_requests;
DROP POLICY IF EXISTS "auth_read_wo_addl_lines"     ON public.wo_additional_material_request_lines;
DROP POLICY IF EXISTS "auth_read_wo_addl_history"   ON public.wo_additional_material_request_history;
CREATE POLICY "auth_read_wo_addl_requests" ON public.wo_additional_material_requests        FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_read_wo_addl_lines"    ON public.wo_additional_material_request_lines   FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_read_wo_addl_history"  ON public.wo_additional_material_request_history FOR SELECT TO authenticated USING (true);

-- 3. Outstanding Replacement Required entries of one Work Order ----------------------------------------------------
-- A need exists once QC has recorded a non-reusable quantity on a created (non-Draft) Job Order receipt of this Work Order.
CREATE OR REPLACE FUNCTION public.wo_addl_outstanding_replacements(p_work_order_id uuid)
RETURNS TABLE (
  grn_line_item_id uuid,
  grn_id uuid,
  grn_number text,
  jo_number text,
  non_reusable_qty numeric
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT li.id, g.id, g.grn_number, j.jo_number, li.non_reusable_qty
    FROM public.grn_line_items li
    JOIN public.grn g ON g.id = li.grn_id
    JOIN public.job_orders j ON j.id = g.source_id
   WHERE g.source_type = 'JO'
     AND g.status <> 'Draft'
     AND li.qc_required IS TRUE
     AND j.work_order_id = p_work_order_id
     AND coalesce(li.non_reusable_qty, 0) > 0
     AND NOT EXISTS (
       SELECT 1 FROM public.wo_additional_material_requests r
        WHERE r.replacement_grn_line_item_id = li.id AND r.status IN ('Pending', 'Issued')
     )
   ORDER BY g.created_at, li.created_at, li.id;
$$;

-- Shared check: the lines of a request against the Work Order's saved plan. Returns the normalised lines.
-- p_lines: [ { "inventory_item_id": uuid, "qty": number }, ... ]  only the materials Production needs more of.
CREATE OR REPLACE FUNCTION public.wo_addl_normalise_lines(p_plan jsonb, p_lines jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_out jsonb := '[]'::jsonb;
  v_el  jsonb;
  v_pl  jsonb;
  v_qty numeric;
  v_n   integer := 0;
BEGIN
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Enter an additional quantity for at least one material.';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_lines) e GROUP BY e->>'inventory_item_id' HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'Each material can appear only once in a request.';
  END IF;
  FOR v_el IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    SELECT e INTO v_pl FROM jsonb_array_elements(coalesce(p_plan, '[]'::jsonb)) e
     WHERE e->>'inventory_item_id' = v_el->>'inventory_item_id' LIMIT 1;
    IF v_pl IS NULL THEN
      RAISE EXCEPTION 'A requested material is not part of this Work Order''s raw-material plan.';
    END IF;
    IF nullif(btrim(coalesce(v_pl->>'uom', '')), '') IS NULL THEN
      RAISE EXCEPTION 'Material % has no UOM on the Work Order plan.', coalesce(v_pl->>'item_code', 'line');
    END IF;
    BEGIN
      v_qty := (v_el->>'qty')::numeric;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'Additional quantity for % is not a number.', coalesce(v_pl->>'item_code', 'a material');
    END;
    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'Additional quantity for % must be greater than zero.', coalesce(v_pl->>'item_code', 'a material');
    END IF;
    IF v_qty <> round(v_qty, 3) THEN
      RAISE EXCEPTION 'Additional quantity for % allows at most 3 decimal places.', coalesce(v_pl->>'item_code', 'a material');
    END IF;
    v_n := v_n + 1;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'line_no', v_n,
      'inventory_item_id', v_pl->>'inventory_item_id',
      'item_code', v_pl->>'item_code',
      'item_name', v_pl->>'item_name',
      'qty', v_qty,
      'uom', btrim(v_pl->>'uom')
    ));
  END LOOP;
  RETURN v_out;
END;
$$;

-- Snapshot of a request used by the history rows.
CREATE OR REPLACE FUNCTION public.wo_addl_request_snapshot(p_request_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'purpose', r.purpose,
    'replacement_grn_number', r.replacement_grn_number,
    'replacement_jo_number', r.replacement_jo_number,
    'reason', r.reason,
    'lines', coalesce((
      SELECT jsonb_agg(jsonb_build_object('item_code', l.item_code, 'item_name', l.item_name, 'qty', l.qty, 'uom', l.uom) ORDER BY l.line_no)
        FROM public.wo_additional_material_request_lines l WHERE l.request_id = r.id
    ), '[]'::jsonb)
  )
  FROM public.wo_additional_material_requests r WHERE r.id = p_request_id;
$$;

-- 4a. Create ------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.wo_addl_request_create(
  p_work_order_id         uuid,
  p_request_key           text,
  p_purpose               text,
  p_replacement_line_id   uuid,
  p_reason                text,
  p_lines                 jsonb,
  p_user_id               uuid,
  p_user_name             text
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_wo      public.work_orders%ROWTYPE;
  v_exist   public.wo_additional_material_requests%ROWTYPE;
  v_repl    record;
  v_lines   jsonb;
  v_el      jsonb;
  v_id      uuid;
  v_no      integer;
BEGIN
  IF btrim(coalesce(p_request_key, '')) = '' THEN
    RAISE EXCEPTION 'A request key is required. Nothing was saved.';
  END IF;

  SELECT * INTO v_wo FROM public.work_orders WHERE id = p_work_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The Work Order was not found. Nothing was saved.';
  END IF;

  SELECT * INTO v_exist FROM public.wo_additional_material_requests WHERE request_key = p_request_key;
  IF FOUND THEN
    RETURN jsonb_build_object('already_saved', true, 'request_id', v_exist.id, 'request_no', v_exist.request_no);
  END IF;

  IF lower(btrim(coalesce(v_wo.status, ''))) NOT IN ('released', 'in process') THEN
    RAISE EXCEPTION 'Additional material cannot be requested while the Work Order is %. Nothing was saved.', coalesce(v_wo.status, 'Draft');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.stores_wo_issues WHERE work_order_id = v_wo.id) THEN
    RAISE EXCEPTION 'Stores has not confirmed the original material issue yet. Nothing was saved.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.wo_additional_material_requests WHERE work_order_id = v_wo.id AND status = 'Pending') THEN
    RAISE EXCEPTION 'PENDING_EXISTS: This Work Order already has a pending additional material request. Nothing was saved.';
  END IF;

  IF p_purpose NOT IN ('Replacement', 'Original material insufficient') THEN
    RAISE EXCEPTION 'Choose a valid purpose. Nothing was saved.';
  END IF;
  IF nullif(btrim(coalesce(p_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'A reason is required. Nothing was saved.';
  END IF;

  IF p_purpose = 'Replacement' THEN
    IF p_replacement_line_id IS NULL THEN
      RAISE EXCEPTION 'Select the Replacement Required entry this request is for. Nothing was saved.';
    END IF;
    SELECT * INTO v_repl FROM public.wo_addl_outstanding_replacements(v_wo.id) o WHERE o.grn_line_item_id = p_replacement_line_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'That Replacement Required entry is not outstanding for this Work Order. Nothing was saved.';
    END IF;
  ELSE
    IF p_replacement_line_id IS NOT NULL THEN
      RAISE EXCEPTION 'A replacement link applies only to the Replacement purpose. Nothing was saved.';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.job_orders j
       WHERE j.work_order_id = v_wo.id AND j.sent_date IS NOT NULL AND lower(btrim(coalesce(j.status, ''))) <> 'cancelled'
    ) THEN
      RAISE EXCEPTION 'The normal Job Order has already been dispatched, so the original material cannot be reported as insufficient. Use Replacement for a QC-recorded need. Nothing was saved.';
    END IF;
  END IF;

  v_lines := public.wo_addl_normalise_lines(v_wo.raw_materials, p_lines);

  SELECT coalesce(max(request_no), 0) + 1 INTO v_no FROM public.wo_additional_material_requests WHERE work_order_id = v_wo.id;

  INSERT INTO public.wo_additional_material_requests (
    work_order_id, wo_number, request_no, purpose,
    replacement_grn_line_item_id, replacement_grn_id, replacement_grn_number, replacement_jo_number, replacement_non_reusable_qty,
    reason, request_key, requested_by, requested_by_name
  ) VALUES (
    v_wo.id, v_wo.wo_number, v_no, p_purpose,
    CASE WHEN p_purpose = 'Replacement' THEN v_repl.grn_line_item_id END,
    CASE WHEN p_purpose = 'Replacement' THEN v_repl.grn_id END,
    CASE WHEN p_purpose = 'Replacement' THEN v_repl.grn_number END,
    CASE WHEN p_purpose = 'Replacement' THEN v_repl.jo_number END,
    CASE WHEN p_purpose = 'Replacement' THEN v_repl.non_reusable_qty END,
    btrim(p_reason), p_request_key, p_user_id, p_user_name
  ) RETURNING id INTO v_id;

  FOR v_el IN SELECT * FROM jsonb_array_elements(v_lines) LOOP
    INSERT INTO public.wo_additional_material_request_lines (request_id, line_no, inventory_item_id, item_code, item_name, qty, uom)
    VALUES (v_id, (v_el->>'line_no')::integer, (v_el->>'inventory_item_id')::uuid, v_el->>'item_code', v_el->>'item_name',
            (v_el->>'qty')::numeric, v_el->>'uom');
  END LOOP;

  INSERT INTO public.wo_additional_material_request_history (request_id, action, reason, new_values, acted_by, acted_by_name)
  VALUES (v_id, 'Requested', btrim(p_reason), public.wo_addl_request_snapshot(v_id), p_user_id, p_user_name);

  RETURN jsonb_build_object('already_saved', false, 'request_id', v_id, 'request_no', v_no);
END;
$$;

-- 4b. Edit a Pending request --------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.wo_addl_request_edit(
  p_request_id            uuid,
  p_expected_version      integer,
  p_purpose               text,
  p_replacement_line_id   uuid,
  p_reason                text,
  p_change_reason         text,
  p_lines                 jsonb,
  p_user_id               uuid,
  p_user_name             text
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_req   public.wo_additional_material_requests%ROWTYPE;
  v_wo    public.work_orders%ROWTYPE;
  v_repl  record;
  v_lines jsonb;
  v_el    jsonb;
  v_old   jsonb;
BEGIN
  SELECT work_order_id INTO v_req.work_order_id FROM public.wo_additional_material_requests WHERE id = p_request_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The request was not found. Nothing was changed.';
  END IF;
  SELECT * INTO v_wo FROM public.work_orders WHERE id = v_req.work_order_id FOR UPDATE;
  SELECT * INTO v_req FROM public.wo_additional_material_requests WHERE id = p_request_id FOR UPDATE;

  IF v_req.status <> 'Pending' THEN
    RAISE EXCEPTION 'NOT_PENDING: This request is already % and can no longer be edited. Nothing was changed.', v_req.status;
  END IF;
  IF p_expected_version IS NULL OR v_req.version <> p_expected_version THEN
    RAISE EXCEPTION 'STALE_REQUEST: This request was changed after you opened it. Reload and review it again. Nothing was changed.';
  END IF;
  IF lower(btrim(coalesce(v_wo.status, ''))) NOT IN ('released', 'in process') THEN
    RAISE EXCEPTION 'The request cannot be edited while the Work Order is %. Nothing was changed.', coalesce(v_wo.status, 'Draft');
  END IF;
  IF nullif(btrim(coalesce(p_change_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'A reason for the change is required. Nothing was changed.';
  END IF;
  IF nullif(btrim(coalesce(p_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'A reason is required. Nothing was changed.';
  END IF;
  IF p_purpose NOT IN ('Replacement', 'Original material insufficient') THEN
    RAISE EXCEPTION 'Choose a valid purpose. Nothing was changed.';
  END IF;

  IF p_purpose = 'Replacement' THEN
    IF p_replacement_line_id IS NULL THEN
      RAISE EXCEPTION 'Select the Replacement Required entry this request is for. Nothing was changed.';
    END IF;
    -- The request's own current link counts as available to itself.
    IF p_replacement_line_id IS DISTINCT FROM v_req.replacement_grn_line_item_id THEN
      SELECT * INTO v_repl FROM public.wo_addl_outstanding_replacements(v_wo.id) o WHERE o.grn_line_item_id = p_replacement_line_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'That Replacement Required entry is not outstanding for this Work Order. Nothing was changed.';
      END IF;
    END IF;
  ELSE
    IF p_replacement_line_id IS NOT NULL THEN
      RAISE EXCEPTION 'A replacement link applies only to the Replacement purpose. Nothing was changed.';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.job_orders j
       WHERE j.work_order_id = v_wo.id AND j.sent_date IS NOT NULL AND lower(btrim(coalesce(j.status, ''))) <> 'cancelled'
    ) THEN
      RAISE EXCEPTION 'The normal Job Order has already been dispatched, so the original material cannot be reported as insufficient. Nothing was changed.';
    END IF;
  END IF;

  v_lines := public.wo_addl_normalise_lines(v_wo.raw_materials, p_lines);
  v_old := public.wo_addl_request_snapshot(v_req.id);

  IF p_purpose = 'Replacement' AND p_replacement_line_id IS DISTINCT FROM v_req.replacement_grn_line_item_id THEN
    UPDATE public.wo_additional_material_requests
       SET replacement_grn_line_item_id = v_repl.grn_line_item_id, replacement_grn_id = v_repl.grn_id,
           replacement_grn_number = v_repl.grn_number, replacement_jo_number = v_repl.jo_number,
           replacement_non_reusable_qty = v_repl.non_reusable_qty
     WHERE id = v_req.id;
  ELSIF p_purpose <> 'Replacement' THEN
    UPDATE public.wo_additional_material_requests
       SET replacement_grn_line_item_id = NULL, replacement_grn_id = NULL, replacement_grn_number = NULL,
           replacement_jo_number = NULL, replacement_non_reusable_qty = NULL
     WHERE id = v_req.id;
  END IF;

  UPDATE public.wo_additional_material_requests
     SET purpose = p_purpose, reason = btrim(p_reason), version = version + 1
   WHERE id = v_req.id;

  DELETE FROM public.wo_additional_material_request_lines WHERE request_id = v_req.id;
  FOR v_el IN SELECT * FROM jsonb_array_elements(v_lines) LOOP
    INSERT INTO public.wo_additional_material_request_lines (request_id, line_no, inventory_item_id, item_code, item_name, qty, uom)
    VALUES (v_req.id, (v_el->>'line_no')::integer, (v_el->>'inventory_item_id')::uuid, v_el->>'item_code', v_el->>'item_name',
            (v_el->>'qty')::numeric, v_el->>'uom');
  END LOOP;

  INSERT INTO public.wo_additional_material_request_history (request_id, action, reason, old_values, new_values, acted_by, acted_by_name)
  VALUES (v_req.id, 'Edited', btrim(p_change_reason), v_old, public.wo_addl_request_snapshot(v_req.id), p_user_id, p_user_name);

  RETURN jsonb_build_object('request_id', v_req.id, 'version', v_req.version + 1);
END;
$$;

-- 4c. Cancel a Pending request ------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.wo_addl_request_cancel(
  p_request_id       uuid,
  p_expected_version integer,
  p_reason           text,
  p_user_id          uuid,
  p_user_name        text
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_req public.wo_additional_material_requests%ROWTYPE;
  v_old jsonb;
BEGIN
  SELECT work_order_id INTO v_req.work_order_id FROM public.wo_additional_material_requests WHERE id = p_request_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The request was not found. Nothing was changed.';
  END IF;
  PERFORM 1 FROM public.work_orders WHERE id = v_req.work_order_id FOR UPDATE;
  SELECT * INTO v_req FROM public.wo_additional_material_requests WHERE id = p_request_id FOR UPDATE;

  IF v_req.status = 'Cancelled' THEN
    RETURN jsonb_build_object('already_cancelled', true, 'request_id', v_req.id);
  END IF;
  IF v_req.status <> 'Pending' THEN
    RAISE EXCEPTION 'NOT_PENDING: This request is already % and cannot be cancelled. Nothing was changed.', v_req.status;
  END IF;
  IF p_expected_version IS NULL OR v_req.version <> p_expected_version THEN
    RAISE EXCEPTION 'STALE_REQUEST: This request was changed after you opened it. Reload and review it again. Nothing was changed.';
  END IF;
  IF nullif(btrim(coalesce(p_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'A reason for cancelling is required. Nothing was changed.';
  END IF;

  v_old := public.wo_addl_request_snapshot(v_req.id);
  UPDATE public.wo_additional_material_requests SET status = 'Cancelled', version = version + 1 WHERE id = v_req.id;
  INSERT INTO public.wo_additional_material_request_history (request_id, action, reason, old_values, acted_by, acted_by_name)
  VALUES (v_req.id, 'Cancelled', btrim(p_reason), v_old, p_user_id, p_user_name);

  RETURN jsonb_build_object('already_cancelled', false, 'request_id', v_req.id);
END;
$$;

-- 5. Stores confirms the full additional handover -----------------------------------------------------------------
-- p_selections: [ { "inventory_item_id": uuid, "stock_source_id": uuid }, ... ]  exactly ONE per request line.
-- Quantities come from the saved request, never from the caller.
CREATE OR REPLACE FUNCTION public.stores_confirm_wo_additional_issue(
  p_work_order_id    uuid,
  p_request_id       uuid,
  p_expected_version integer,
  p_issue_key        uuid,
  p_issue_date       date,
  p_selections       jsonb,
  p_user_id          uuid,
  p_user_name        text
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_wo        public.work_orders%ROWTYPE;
  v_issue     public.stores_wo_issues%ROWTYPE;
  v_req       public.wo_additional_material_requests%ROWTYPE;
  v_line      public.wo_additional_material_request_lines%ROWTYPE;
  v_src       public.inventory_stock_sources%ROWTYPE;
  v_hs        public.grn_line_heat_sources%ROWTYPE;
  v_dec       public.rmt_heat_decisions%ROWTYPE;
  v_sel       uuid;
  v_today     date;
  v_floor     date;
  v_src_date  date;
  v_avail     numeric;
  v_res       jsonb;
  v_mi_id     uuid;
  v_next_no   integer;
  v_line_cnt  integer;
  v_sel_cnt   integer;
  v_old       jsonb;
BEGIN
  IF p_work_order_id IS NULL OR p_request_id IS NULL OR p_issue_key IS NULL THEN
    RAISE EXCEPTION 'The request was not identified. Nothing was issued.';
  END IF;

  SELECT * INTO v_wo FROM public.work_orders WHERE id = p_work_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The Work Order was not found. Nothing was issued.';
  END IF;

  SELECT * INTO v_req FROM public.wo_additional_material_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR v_req.work_order_id <> p_work_order_id THEN
    RAISE EXCEPTION 'The additional material request was not found on this Work Order. Nothing was issued.';
  END IF;

  IF v_req.status = 'Issued' THEN
    IF v_req.issue_request_key = p_issue_key::text THEN
      RETURN jsonb_build_object('already_issued', true, 'request_id', v_req.id, 'issue_date', v_req.issue_date,
                                'issued_by', v_req.issued_by_name, 'issued_at', v_req.issued_at);
    END IF;
    RAISE EXCEPTION 'ALREADY_ISSUED: This request has already been issued. Reload to see the saved issue. Nothing was issued.';
  END IF;
  IF v_req.status = 'Cancelled' THEN
    RAISE EXCEPTION 'CANCELLED: This request was cancelled by Production. Reload to see the current state. Nothing was issued.';
  END IF;
  IF p_expected_version IS NULL OR v_req.version <> p_expected_version THEN
    RAISE EXCEPTION 'STALE_REQUEST: The request was changed after you opened it. Reload, review it and select the sources again. Nothing was issued.';
  END IF;

  IF lower(btrim(coalesce(v_wo.status, ''))) NOT IN ('released', 'in process') THEN
    RAISE EXCEPTION 'Material cannot be issued to a % Work Order. Nothing was issued.', coalesce(v_wo.status, 'Draft');
  END IF;

  SELECT * INTO v_issue FROM public.stores_wo_issues WHERE work_order_id = v_wo.id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The original material issue has not been confirmed yet. Nothing was issued.';
  END IF;

  SELECT count(*) INTO v_line_cnt FROM public.wo_additional_material_request_lines WHERE request_id = v_req.id;
  IF p_selections IS NULL OR jsonb_typeof(p_selections) <> 'array' THEN
    RAISE EXCEPTION 'A source must be selected for every material line. Nothing was issued.';
  END IF;
  SELECT count(*) INTO v_sel_cnt FROM jsonb_array_elements(p_selections);
  IF v_sel_cnt <> v_line_cnt THEN
    RAISE EXCEPTION 'Exactly one source must be selected for each of the % requested material lines. Nothing was issued.', v_line_cnt;
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_selections) s GROUP BY s->>'inventory_item_id' HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'Only one source can be selected per material line. Nothing was issued.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.wo_additional_material_request_lines l
     WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_selections) s
                        WHERE s->>'inventory_item_id' = l.inventory_item_id::text AND nullif(s->>'stock_source_id', '') IS NOT NULL)
       AND l.request_id = v_req.id
  ) THEN
    RAISE EXCEPTION 'A source must be selected for every requested material line. Nothing was issued.';
  END IF;

  IF p_issue_date IS NULL THEN
    RAISE EXCEPTION 'Issue Date is required. Nothing was issued.';
  END IF;
  v_today := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  IF p_issue_date > v_today THEN
    RAISE EXCEPTION 'Issue Date cannot be in the future. Nothing was issued.';
  END IF;
  v_floor := greatest(v_issue.issue_date, (v_req.requested_at AT TIME ZONE 'Asia/Kolkata')::date);
  IF p_issue_date < v_floor THEN
    RAISE EXCEPTION 'Issue Date cannot be earlier than the original issue or the request date (%). Nothing was issued.', to_char(v_floor, 'DD Mon YYYY');
  END IF;

  -- Lock every selected source in a fixed order.
  FOR v_line IN SELECT * FROM public.wo_additional_material_request_lines WHERE request_id = v_req.id ORDER BY inventory_item_id LOOP
    v_sel := nullif((SELECT s->>'stock_source_id' FROM jsonb_array_elements(p_selections) s
                      WHERE s->>'inventory_item_id' = v_line.inventory_item_id::text), '')::uuid;
    PERFORM 1 FROM public.inventory_stock_sources WHERE id = v_sel FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The selected source for % no longer exists. Select another source. Nothing was issued.', coalesce(v_line.item_code, 'a material');
    END IF;
  END LOOP;

  FOR v_line IN SELECT * FROM public.wo_additional_material_request_lines WHERE request_id = v_req.id ORDER BY inventory_item_id LOOP
    v_sel := nullif((SELECT s->>'stock_source_id' FROM jsonb_array_elements(p_selections) s
                      WHERE s->>'inventory_item_id' = v_line.inventory_item_id::text), '')::uuid;
    SELECT * INTO v_src FROM public.inventory_stock_sources WHERE id = v_sel;

    IF v_src.inventory_item_id <> v_line.inventory_item_id THEN
      RAISE EXCEPTION 'The selected source for % belongs to a different Item. Nothing was issued.', coalesce(v_line.item_code, 'a material');
    END IF;
    IF v_src.heat_source_id IS NULL OR v_src.testing_entry_id IS NULL OR nullif(btrim(coalesce(v_src.heat_no, '')), '') IS NULL THEN
      RAISE EXCEPTION 'The selected source for % is not a Quality-approved Heat received into stock. Nothing was issued.', v_line.item_code;
    END IF;
    IF lower(btrim(coalesce(v_src.uom, ''))) <> lower(btrim(v_line.uom)) THEN
      RAISE EXCEPTION 'The selected source for % is in % but the request is in %. No unit conversion is applied. Nothing was issued.',
        v_line.item_code, coalesce(v_src.uom, 'no unit'), v_line.uom;
    END IF;

    -- One heat per raw material on a Work Order: never combine a different heat for the same Item.
    IF NOT EXISTS (SELECT 1 FROM public.stores_wo_issue_lines l WHERE l.issue_id = v_issue.id AND l.inventory_item_id = v_line.inventory_item_id) THEN
      RAISE EXCEPTION 'HEAT_MIX: % has no original issue on this Work Order, so its heat cannot be matched. Nothing was issued.', v_line.item_code;
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.stores_wo_issue_lines l
       WHERE l.issue_id = v_issue.id AND l.inventory_item_id = v_line.inventory_item_id
         AND lower(btrim(coalesce(l.heat_no, ''))) <> lower(btrim(v_src.heat_no))
    ) THEN
      RAISE EXCEPTION 'HEAT_MIX: % was issued to this Work Order from a different Heat. Additional material must come from the same Heat (%). Nothing was issued.',
        v_line.item_code,
        (SELECT string_agg(DISTINCT l.heat_no, ', ') FROM public.stores_wo_issue_lines l WHERE l.issue_id = v_issue.id AND l.inventory_item_id = v_line.inventory_item_id);
    END IF;

    SELECT * INTO v_hs FROM public.grn_line_heat_sources WHERE id = v_src.heat_source_id;
    IF NOT FOUND OR v_hs.qc_status <> 'Approved' OR coalesce(v_hs.stock_received_qty, 0) <= 0 THEN
      RAISE EXCEPTION 'Heat % (%) is no longer approved and received into stock. Nothing was issued.', v_src.heat_no, v_line.item_code;
    END IF;
    SELECT * INTO v_dec FROM public.rmt_heat_decisions WHERE entry_id = v_src.testing_entry_id;
    IF NOT FOUND OR v_dec.decision <> 'Approved' THEN
      RAISE EXCEPTION 'The Quality approval for Heat % (%) is no longer in effect. Nothing was issued.', v_src.heat_no, v_line.item_code;
    END IF;

    v_avail := v_src.posted_qty - public.inventory_source_reserved_qty(v_src.id);
    IF round(v_avail, 3) < round(v_line.qty, 3) THEN
      RAISE EXCEPTION 'Heat % (%) has only % free but % is requested. One source must cover the full quantity. Nothing was issued.',
        v_src.heat_no, v_line.item_code, round(v_avail, 3), round(v_line.qty, 3);
    END IF;

    v_src_date := coalesce(v_src.stock_receipt_date, (v_src.posted_at AT TIME ZONE 'Asia/Kolkata')::date);
    IF p_issue_date < v_src_date THEN
      RAISE EXCEPTION 'Issue Date cannot be earlier than the stock receipt date (%) of Heat % (%). Nothing was issued.',
        to_char(v_src_date, 'DD Mon YYYY'), v_src.heat_no, v_line.item_code;
    END IF;

    -- The one existing posting path: Current unchanged, Reserved +qty, Available -qty.
    v_res := public.wo_material_issue_confirm(
      v_src.id, v_wo.id, v_line.qty,
      'stores-wo-addl-issue:' || p_issue_key::text || ':' || v_line.line_no::text,
      p_user_id, p_user_name
    );
    IF coalesce((v_res->>'already_posted')::boolean, false) THEN
      RAISE EXCEPTION 'A reservation for % already exists for this request. Nothing was issued.', v_line.item_code;
    END IF;
    v_mi_id := (v_res->>'issue_id')::uuid;
    UPDATE public.inventory_material_issues SET issue_date = p_issue_date WHERE id = v_mi_id;

    SELECT coalesce(max(line_no), 0) + 1 INTO v_next_no FROM public.stores_wo_issue_lines WHERE issue_id = v_issue.id;
    INSERT INTO public.stores_wo_issue_lines (
      issue_id, line_no, inventory_item_id, item_code, item_name, planned_qty, issued_qty, uom,
      stock_source_id, material_issue_id, grn_id, grn_number, grn_line_item_id, heat_source_id, testing_entry_id, heat_no,
      additional_request_id, additional_issue_date
    ) VALUES (
      v_issue.id, v_next_no, v_line.inventory_item_id, v_line.item_code, v_line.item_name,
      round(v_line.qty, 3), round(v_line.qty, 3), v_line.uom,
      v_src.id, v_mi_id, v_src.grn_id, v_src.grn_number, v_src.grn_line_item_id, v_src.heat_source_id, v_src.testing_entry_id, v_src.heat_no,
      v_req.id, p_issue_date
    );
  END LOOP;

  v_old := public.wo_addl_request_snapshot(v_req.id);
  UPDATE public.wo_additional_material_requests
     SET status = 'Issued', version = version + 1, issue_request_key = p_issue_key::text,
         issue_date = p_issue_date, issued_by_name = p_user_name, issued_at = now()
   WHERE id = v_req.id;
  INSERT INTO public.wo_additional_material_request_history (request_id, action, reason, old_values, acted_by, acted_by_name)
  VALUES (v_req.id, 'Issued', NULL, v_old, p_user_id, p_user_name);

  RETURN jsonb_build_object('already_issued', false, 'request_id', v_req.id, 'issue_date', p_issue_date,
                            'issued_by', p_user_name, 'issued_at', now());
END;
$$;

REVOKE ALL ON FUNCTION public.wo_addl_outstanding_replacements(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.wo_addl_normalise_lines(jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.wo_addl_request_snapshot(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.wo_addl_request_create(uuid, text, text, uuid, text, jsonb, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.wo_addl_request_edit(uuid, integer, text, uuid, text, text, jsonb, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.wo_addl_request_cancel(uuid, integer, text, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.stores_confirm_wo_additional_issue(uuid, uuid, integer, uuid, date, jsonb, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.wo_addl_outstanding_replacements(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.wo_addl_normalise_lines(jsonb, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.wo_addl_request_snapshot(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.wo_addl_request_create(uuid, text, text, uuid, text, jsonb, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.wo_addl_request_edit(uuid, integer, text, uuid, text, text, jsonb, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.wo_addl_request_cancel(uuid, integer, text, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.stores_confirm_wo_additional_issue(uuid, uuid, integer, uuid, date, jsonb, uuid, text) TO service_role;
