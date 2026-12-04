-- 168: Stores -> Issue to Production -> Confirm Issue & Reserve (one full physical issue of ALL planned materials of a Work Order).
-- Run manually in the Supabase SQL editor. Safe to re-run. Run AFTER 158, 159, 160, 163 and 165.
--
-- What this adds (all additive, nothing existing is altered except one new nullable column):
--   1. inventory_material_issues.issue_date      the actual physical handover date. Existing issues keep NULL (History then falls back
--                                                to the recording date exactly as before). confirmed_by / confirmed_at stay the actual audit.
--   2. stores_wo_issues                          ONE saved full issue per Work Order (UNIQUE work_order_id, UNIQUE request_id):
--                                                plan version (amendment_no), Issue Date, Issued By, Recorded At.
--   3. stores_wo_issue_lines                     one row per material line: Planned Qty = Issued Qty, UOM, the exact stock source,
--                                                GRN / GRN line, Heat source / testing row, Heat Number and the linked
--                                                inventory_material_issues row (the reservation).
--                                                Both tables are read-only after saving (UPDATE / DELETE blocked by trigger).
--   4. stores_confirm_wo_issue()                 ONE locked transaction that rechecks the CURRENT saved plan, the request, the Issue Date
--                                                and EVERY selected source, then saves the issue and ALL reservations together:
--                                                  - the posting itself is the existing wo_material_issue_confirm() (script 158), so there is
--                                                    no second posting path: Current Stock unchanged, Reserved +qty, Available -qty
--                                                  - one source per line, covering the FULL saved Planned Qty (no mixing, no sibling
--                                                    substitution, no unit conversion, no reduced quantity)
--                                                  - the source must be a Heat received into stock by Stores whose Quality approval is
--                                                    still in effect, in the Item's own UOM, with enough FREE quantity right now
--                                                  - Issue Date: required, not in the future (IST), not before the Work Order Release
--                                                    and not before ANY selected source's stock receipt date
--                                                  - any failing line rolls back everything; a retry of the same request id returns the
--                                                    saved result and posts nothing; a second request for a fulfilled Work Order is refused
--
-- Not changed: Current Stock rules, Available = Current - Reserved, the existing Handover & Returns screen and functions, GRN receiving,
-- Raw Material Testing, supplier returns, Work Order tables / status flow / amendment function, job orders, vendor dispatch.
-- No consumption, finished output, vendor WIP or dispatch is created here.

-- 1. Issue Date on the existing reservation row -------------------------------------------------------------------
ALTER TABLE public.inventory_material_issues ADD COLUMN IF NOT EXISTS issue_date date;

-- 2. Saved full issue ---------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.stores_wo_issues (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id    uuid NOT NULL UNIQUE,
  wo_number        text,
  amendment_no     integer NOT NULL DEFAULT 0,
  request_id       uuid NOT NULL UNIQUE,
  issue_date       date NOT NULL,
  issued_by        uuid,
  issued_by_name   text,
  recorded_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.stores_wo_issue_lines (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_id           uuid NOT NULL REFERENCES public.stores_wo_issues(id),
  line_no            integer NOT NULL,
  inventory_item_id  uuid NOT NULL,
  item_code          text,
  item_name          text,
  planned_qty        numeric(18,3) NOT NULL CHECK (planned_qty > 0),
  issued_qty         numeric(18,3) NOT NULL CHECK (issued_qty > 0),
  uom                text,
  stock_source_id    uuid NOT NULL,
  material_issue_id  uuid NOT NULL UNIQUE,
  grn_id             uuid,
  grn_number         text,
  grn_line_item_id   uuid,
  heat_source_id     uuid,
  testing_entry_id   uuid,
  heat_no            text,
  CONSTRAINT stores_wo_issue_lines_issued_eq_planned CHECK (issued_qty = planned_qty),
  UNIQUE (issue_id, line_no)
);

CREATE INDEX IF NOT EXISTS idx_stores_wo_issue_lines_issue  ON public.stores_wo_issue_lines (issue_id);
CREATE INDEX IF NOT EXISTS idx_stores_wo_issue_lines_source ON public.stores_wo_issue_lines (stock_source_id);

CREATE OR REPLACE FUNCTION public.stores_wo_issue_readonly()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'A saved Stores issue is read-only. Use the Correct Issue action for permitted corrections.';
END;
$$;

DROP TRIGGER IF EXISTS trg_stores_wo_issues_readonly ON public.stores_wo_issues;
CREATE TRIGGER trg_stores_wo_issues_readonly
  BEFORE UPDATE OR DELETE ON public.stores_wo_issues
  FOR EACH ROW EXECUTE FUNCTION public.stores_wo_issue_readonly();

DROP TRIGGER IF EXISTS trg_stores_wo_issue_lines_readonly ON public.stores_wo_issue_lines;
CREATE TRIGGER trg_stores_wo_issue_lines_readonly
  BEFORE UPDATE OR DELETE ON public.stores_wo_issue_lines
  FOR EACH ROW EXECUTE FUNCTION public.stores_wo_issue_readonly();

ALTER TABLE public.stores_wo_issues      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stores_wo_issue_lines ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_stores_wo_issues"      ON public.stores_wo_issues;
DROP POLICY IF EXISTS "auth_read_stores_wo_issue_lines" ON public.stores_wo_issue_lines;
CREATE POLICY "auth_read_stores_wo_issues"      ON public.stores_wo_issues      FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_read_stores_wo_issue_lines" ON public.stores_wo_issue_lines FOR SELECT TO authenticated USING (true);

-- 3. Confirm Issue & Reserve --------------------------------------------------------------------------------------
-- p_selections: [ { "inventory_item_id": uuid, "stock_source_id": uuid }, ... ]  exactly ONE per planned material line.
-- Quantities are NEVER taken from the caller: they are read from the Work Order's current saved plan under a row lock.
-- Errors start with a code the server maps to a message: ALREADY_FULFILLED, STALE_PLAN, otherwise a plain message.
CREATE OR REPLACE FUNCTION public.stores_confirm_wo_issue(
  p_work_order_id      uuid,
  p_request_id         uuid,
  p_issue_date         date,
  p_expected_amendment integer,
  p_selections         jsonb,
  p_user_id            uuid,
  p_user_name          text
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_wo        public.work_orders%ROWTYPE;
  v_existing  public.stores_wo_issues%ROWTYPE;
  v_src       public.inventory_stock_sources%ROWTYPE;
  v_hs        public.grn_line_heat_sources%ROWTYPE;
  v_dec       public.rmt_heat_decisions%ROWTYPE;
  v_line      record;
  v_plan      jsonb;
  v_work      jsonb;
  v_plan_cnt  integer;
  v_sel_cnt   integer;
  v_dist_cnt  integer;
  v_issue_id  uuid;
  v_recorded  timestamptz;
  v_today     date;
  v_release   date;
  v_src_date  date;
  v_avail     numeric;
  v_res       jsonb;
  v_mi_id     uuid;
BEGIN
  IF p_work_order_id IS NULL OR p_request_id IS NULL THEN
    RAISE EXCEPTION 'The Work Order request was not identified. Nothing was issued.';
  END IF;

  -- Serialise everything for this Work Order, then see whether it was already saved.
  SELECT * INTO v_wo FROM public.work_orders WHERE id = p_work_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The Work Order was not found. Nothing was issued.';
  END IF;

  SELECT * INTO v_existing FROM public.stores_wo_issues WHERE request_id = p_request_id;
  IF FOUND THEN
    IF v_existing.work_order_id <> p_work_order_id THEN
      RAISE EXCEPTION 'This request belongs to a different Work Order. Nothing was issued.';
    END IF;
    RETURN jsonb_build_object(
      'already_issued', true, 'issue_id', v_existing.id, 'issue_date', v_existing.issue_date,
      'issued_by', v_existing.issued_by_name, 'recorded_at', v_existing.recorded_at
    );
  END IF;

  SELECT * INTO v_existing FROM public.stores_wo_issues WHERE work_order_id = p_work_order_id;
  IF FOUND THEN
    RAISE EXCEPTION 'ALREADY_FULFILLED: Material for this Work Order has already been issued. Reload to see the saved issue. Nothing was issued.';
  END IF;

  IF lower(btrim(coalesce(v_wo.status, ''))) NOT IN ('released', 'in process') THEN
    RAISE EXCEPTION 'Material cannot be issued to a % Work Order. Nothing was issued.', coalesce(v_wo.status, 'Draft');
  END IF;

  IF p_expected_amendment IS NULL OR coalesce(v_wo.amendment_no, 0) <> p_expected_amendment THEN
    RAISE EXCEPTION 'STALE_PLAN: The Work Order material plan changed after you opened it. Reload, review the current plan and select the sources again. Nothing was issued.';
  END IF;

  -- The CURRENT saved plan is the only quantity source.
  v_plan := coalesce(v_wo.raw_materials, '[]'::jsonb);
  IF jsonb_typeof(v_plan) <> 'array' OR jsonb_array_length(v_plan) = 0 THEN
    RAISE EXCEPTION 'This Work Order has no planned raw materials. Nothing was issued.';
  END IF;
  v_plan_cnt := jsonb_array_length(v_plan);

  IF p_selections IS NULL OR jsonb_typeof(p_selections) <> 'array' THEN
    RAISE EXCEPTION 'A source must be selected for every material line. Nothing was issued.';
  END IF;
  SELECT count(*) INTO v_sel_cnt FROM jsonb_array_elements(p_selections);
  IF v_sel_cnt <> v_plan_cnt THEN
    RAISE EXCEPTION 'Exactly one source must be selected for each of the % planned material lines. Nothing was issued.', v_plan_cnt;
  END IF;

  -- Every plan line must be complete, with a positive full Planned Qty and a UOM.
  SELECT count(DISTINCT nullif(e->>'inventory_item_id', '')) INTO v_dist_cnt FROM jsonb_array_elements(v_plan) e;
  IF v_dist_cnt <> v_plan_cnt THEN
    RAISE EXCEPTION 'The Work Order material plan has an incomplete or repeated Item. Nothing was issued.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_plan) e
     WHERE nullif(e->>'inventory_item_id', '') IS NULL
        OR nullif(e->>'planned_qty', '') IS NULL
        OR (e->>'planned_qty')::numeric <= 0
        OR nullif(btrim(coalesce(e->>'uom', '')), '') IS NULL
  ) THEN
    RAISE EXCEPTION 'Every planned material needs an Item, a Planned Qty greater than zero and a UOM. Nothing was issued.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_selections) s GROUP BY s->>'inventory_item_id' HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Only one source can be selected per material line. Nothing was issued.';
  END IF;

  -- Pair each plan line with its single selected source. Selections for other Items cannot be used.
  SELECT jsonb_agg(jsonb_build_object(
           'line_no', x.line_no, 'item_id', x.item_id, 'item_code', x.item_code, 'item_name', x.item_name,
           'planned_qty', x.planned_qty, 'uom', x.uom, 'source_id', x.source_id))
    INTO v_work
    FROM (
      SELECT p.ord::integer AS line_no,
             (p.elem->>'inventory_item_id')::uuid AS item_id,
             p.elem->>'item_code' AS item_code,
             p.elem->>'item_name' AS item_name,
             round((p.elem->>'planned_qty')::numeric, 3) AS planned_qty,
             btrim(p.elem->>'uom') AS uom,
             (SELECT nullif(s->>'stock_source_id', '')::uuid
                FROM jsonb_array_elements(p_selections) s
               WHERE (s->>'inventory_item_id') = (p.elem->>'inventory_item_id')) AS source_id,
             (SELECT count(*) FROM jsonb_array_elements(p_selections) s
               WHERE (s->>'inventory_item_id') = (p.elem->>'inventory_item_id')) AS sel_count
        FROM jsonb_array_elements(v_plan) WITH ORDINALITY AS p(elem, ord)
    ) x;

  IF EXISTS (
    SELECT 1 FROM jsonb_to_recordset(v_work) AS t(source_id uuid) WHERE t.source_id IS NULL
  ) OR (
    SELECT count(DISTINCT t.source_id) FROM jsonb_to_recordset(v_work) AS t(source_id uuid)
  ) <> v_plan_cnt THEN
    RAISE EXCEPTION 'Exactly one valid source must be selected for every planned material line. Nothing was issued.';
  END IF;

  -- Issue Date rules.
  IF p_issue_date IS NULL THEN
    RAISE EXCEPTION 'Issue Date is required. Nothing was issued.';
  END IF;
  v_today := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  IF p_issue_date > v_today THEN
    RAISE EXCEPTION 'Issue Date cannot be in the future. Nothing was issued.';
  END IF;

  SELECT (min(event_at) AT TIME ZONE 'Asia/Kolkata')::date INTO v_release
    FROM public.work_order_history WHERE wo_id = v_wo.id AND action = 'Released';
  IF v_release IS NULL THEN
    v_release := (v_wo.created_at AT TIME ZONE 'Asia/Kolkata')::date;
  END IF;
  IF p_issue_date < v_release THEN
    RAISE EXCEPTION 'Issue Date cannot be earlier than the Work Order Release date (%). Nothing was issued.', to_char(v_release, 'DD Mon YYYY');
  END IF;

  -- Lock every selected source in a fixed order so two Work Orders cannot over-allocate or deadlock each other.
  FOR v_line IN
    SELECT * FROM jsonb_to_recordset(v_work)
      AS t(line_no integer, item_id uuid, item_code text, item_name text, planned_qty numeric, uom text, source_id uuid)
     ORDER BY item_id, source_id
  LOOP
    PERFORM 1 FROM public.inventory_stock_sources WHERE id = v_line.source_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The selected source for % no longer exists. Select another source. Nothing was issued.', coalesce(v_line.item_code, 'a material');
    END IF;
  END LOOP;

  INSERT INTO public.stores_wo_issues (work_order_id, wo_number, amendment_no, request_id, issue_date, issued_by, issued_by_name)
  VALUES (v_wo.id, v_wo.wo_number, coalesce(v_wo.amendment_no, 0), p_request_id, p_issue_date, p_user_id, p_user_name)
  RETURNING id, recorded_at INTO v_issue_id, v_recorded;

  FOR v_line IN
    SELECT * FROM jsonb_to_recordset(v_work)
      AS t(line_no integer, item_id uuid, item_code text, item_name text, planned_qty numeric, uom text, source_id uuid)
     ORDER BY item_id, source_id
  LOOP
    SELECT * INTO v_src FROM public.inventory_stock_sources WHERE id = v_line.source_id;

    IF v_src.inventory_item_id <> v_line.item_id THEN
      RAISE EXCEPTION 'The selected source for % belongs to a different Item. Nothing was issued.', coalesce(v_line.item_code, 'a material');
    END IF;
    IF v_src.heat_source_id IS NULL OR v_src.testing_entry_id IS NULL OR nullif(btrim(coalesce(v_src.heat_no, '')), '') IS NULL THEN
      RAISE EXCEPTION 'The selected source for % is not a Quality-approved Heat received into stock. Select another source. Nothing was issued.', v_line.item_code;
    END IF;
    IF lower(btrim(coalesce(v_src.uom, ''))) <> lower(btrim(v_line.uom)) THEN
      RAISE EXCEPTION 'The selected source for % is in % but the plan is in %. No unit conversion is applied. Nothing was issued.',
        v_line.item_code, coalesce(v_src.uom, 'no unit'), v_line.uom;
    END IF;

    SELECT * INTO v_hs FROM public.grn_line_heat_sources WHERE id = v_src.heat_source_id;
    IF NOT FOUND OR v_hs.qc_status <> 'Approved' OR coalesce(v_hs.stock_received_qty, 0) <= 0 THEN
      RAISE EXCEPTION 'Heat % (%) is no longer approved and received into stock. Select another source. Nothing was issued.', v_src.heat_no, v_line.item_code;
    END IF;
    SELECT * INTO v_dec FROM public.rmt_heat_decisions WHERE entry_id = v_src.testing_entry_id;
    IF NOT FOUND OR v_dec.decision <> 'Approved' THEN
      RAISE EXCEPTION 'The Quality approval for Heat % (%) is no longer in effect. Select another source. Nothing was issued.', v_src.heat_no, v_line.item_code;
    END IF;

    v_avail := v_src.posted_qty - public.inventory_source_reserved_qty(v_src.id);
    IF round(v_avail, 3) < round(v_line.planned_qty, 3) THEN
      RAISE EXCEPTION 'Heat % (%) has only % free but % is planned. One source must cover the full Planned Qty - select another source. Nothing was issued.',
        v_src.heat_no, v_line.item_code, round(v_avail, 3), round(v_line.planned_qty, 3);
    END IF;

    v_src_date := coalesce(v_src.stock_receipt_date, (v_src.posted_at AT TIME ZONE 'Asia/Kolkata')::date);
    IF p_issue_date < v_src_date THEN
      RAISE EXCEPTION 'Issue Date cannot be earlier than the stock receipt date (%) of Heat % (%). Nothing was issued.',
        to_char(v_src_date, 'DD Mon YYYY'), v_src.heat_no, v_line.item_code;
    END IF;

    -- The one existing posting path: Current unchanged, Reserved +qty, Available -qty.
    v_res := public.wo_material_issue_confirm(
      v_src.id, v_wo.id, v_line.planned_qty,
      'stores-wo-issue:' || p_request_id::text || ':' || v_line.line_no::text,
      p_user_id, p_user_name
    );
    IF coalesce((v_res->>'already_posted')::boolean, false) THEN
      RAISE EXCEPTION 'A reservation for % already exists for this request. Nothing was issued.', v_line.item_code;
    END IF;
    v_mi_id := (v_res->>'issue_id')::uuid;

    UPDATE public.inventory_material_issues SET issue_date = p_issue_date WHERE id = v_mi_id;

    INSERT INTO public.stores_wo_issue_lines (
      issue_id, line_no, inventory_item_id, item_code, item_name, planned_qty, issued_qty, uom,
      stock_source_id, material_issue_id, grn_id, grn_number, grn_line_item_id, heat_source_id, testing_entry_id, heat_no
    ) VALUES (
      v_issue_id, v_line.line_no, v_line.item_id, v_line.item_code, v_line.item_name,
      round(v_line.planned_qty, 3), round(v_line.planned_qty, 3), v_line.uom,
      v_src.id, v_mi_id, v_src.grn_id, v_src.grn_number, v_src.grn_line_item_id, v_src.heat_source_id, v_src.testing_entry_id, v_src.heat_no
    );
  END LOOP;

  RETURN jsonb_build_object(
    'already_issued', false, 'issue_id', v_issue_id, 'issue_date', p_issue_date,
    'issued_by', p_user_name, 'recorded_at', v_recorded
  );
END;
$$;

REVOKE ALL ON FUNCTION public.stores_confirm_wo_issue(uuid, uuid, date, integer, jsonb, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.stores_confirm_wo_issue(uuid, uuid, date, integer, jsonb, uuid, text) TO service_role;
