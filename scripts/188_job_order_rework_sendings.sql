-- 188_job_order_rework_sendings.sql
--
-- Job Order: Rework History, Send for Rework and Amend Rework Sending.
-- Run manually, once. Fully additive: no existing table, column, function, trigger or view is altered or replaced.
-- It only ADDS three tables and three functions, and (inside jo_rework_send / jo_rework_amend) it updates
-- grn_line_items.rework_sent_qty - the column script 184 already created and the QC amendment already protects.
--
-- 1. job_order_rework_sendings   one row per physical rework sending of an original JO (reference <JO No>/RW-NN).
-- 2. job_order_rework_sources    quantity drawn from each source GRN Item line, kept for every sending.
-- 3. job_order_rework_amendments old/new values, reason, user and time of every pre-return amendment.
-- 4. jo_rework_eligible_sources  the ONE definition of an eligible source line (read by the screen and re-run when saving).
-- 5. jo_rework_send              locked transaction that records one sending, its reference and the source allocations.
-- 6. jo_rework_amend             locked transaction that corrects a sending before any return GRN is created.
--
-- No new Job Order, no material issue and no stock posting is created: this is the same pieces going back to the vendor.

-- 1. Sendings ---------------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.job_order_rework_sendings (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_order_id             uuid NOT NULL,
  work_order_id            uuid,
  work_order_operation_id  uuid,
  vendor_id                uuid,
  component_code           text,
  uom                      text,
  rework_seq               integer NOT NULL CHECK (rework_seq > 0),
  rework_reference         text NOT NULL,
  sent_date                date NOT NULL,
  sent_qty                 numeric(18,3) NOT NULL CHECK (sent_qty > 0),
  status                   text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active')),
  amendment_count          integer NOT NULL DEFAULT 0,
  request_key              text,
  created_at               timestamptz NOT NULL DEFAULT now(),
  created_by               uuid,
  created_by_name          text
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_jo_rework_seq       ON public.job_order_rework_sendings (job_order_id, rework_seq);
CREATE UNIQUE INDEX IF NOT EXISTS uq_jo_rework_reference ON public.job_order_rework_sendings (rework_reference);
CREATE UNIQUE INDEX IF NOT EXISTS uq_jo_rework_request   ON public.job_order_rework_sendings (request_key) WHERE request_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_jo_rework_jo              ON public.job_order_rework_sendings (job_order_id);

-- 2. Source allocations -----------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.job_order_rework_sources (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rework_sending_id  uuid NOT NULL REFERENCES public.job_order_rework_sendings(id),
  grn_id             uuid NOT NULL,
  grn_line_id        uuid NOT NULL,
  qty                numeric(18,3) NOT NULL CHECK (qty > 0),
  created_at         timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_jo_rework_source_line ON public.job_order_rework_sources (rework_sending_id, grn_line_id);
CREATE INDEX IF NOT EXISTS idx_jo_rework_source_line       ON public.job_order_rework_sources (grn_line_id);

-- 3. Amendment history ------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.job_order_rework_amendments (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rework_sending_id  uuid NOT NULL REFERENCES public.job_order_rework_sendings(id),
  amendment_no       integer NOT NULL,
  reason             text NOT NULL,
  previous_details   jsonb NOT NULL,
  amended_details    jsonb NOT NULL,
  amended_by         uuid,
  amended_by_name    text,
  amended_at         timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_jo_rework_amendment_no ON public.job_order_rework_amendments (rework_sending_id, amendment_no);

-- Same access model as the other service-only Job Order tables: the application reads/writes through the server.
ALTER TABLE public.job_order_rework_sendings   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_order_rework_sources    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_order_rework_amendments ENABLE ROW LEVEL SECURITY;

-- 4. Eligible source lines ---------------------------------------------------------------------------------------------
-- A line is eligible only when ALL of these hold:
--   * its GRN is a created (non-Draft) Job Order receipt of THIS exact Job Order;
--   * the item is the Job Order's component and QC is required and has been recorded;
--   * it still has QC-classified Rework Qty that is not yet allocated to a sending;
--   * the sending the GRN returned against belongs to this same Job Order and carries the same Work Order, operation
--     and vendor as the Job Order: either its original sending (or a legacy receipt with no sending recorded) or one of
--     its own earlier rework sendings.
CREATE OR REPLACE FUNCTION public.jo_rework_eligible_sources(p_jo_id uuid)
RETURNS TABLE (
  grn_line_id        uuid,
  grn_id             uuid,
  grn_number         text,
  grn_date           date,
  source_sending_id  uuid,
  rework_reference   text,
  rework_qty         numeric,
  rework_sent_qty    numeric,
  pending_qty        numeric
)
LANGUAGE sql STABLE
AS $$
  SELECT li.id,
         g.id,
         g.grn_number,
         g.grn_date,
         g.source_sending_id,
         rs.rework_reference,
         coalesce(li.rework_qty, 0),
         coalesce(li.rework_sent_qty, 0),
         coalesce(li.rework_qty, 0) - coalesce(li.rework_sent_qty, 0)
    FROM public.job_orders jo
    JOIN public.grn g
      ON g.source_type = 'JO' AND g.source_id = jo.id AND g.status <> 'Draft'
    JOIN public.grn_line_items li ON li.grn_id = g.id
    LEFT JOIN public.job_order_rework_sendings rs ON rs.id = g.source_sending_id
   WHERE jo.id = p_jo_id
     AND lower(btrim(coalesce(li.item_code, ''))) = lower(btrim(coalesce(jo.component_code, '')))
     AND li.qc_required IS TRUE
     AND coalesce(li.inspection_status, 'Pending') <> 'Pending'
     AND coalesce(li.rework_qty, 0) - coalesce(li.rework_sent_qty, 0) > 0
     AND (
       (g.source_sending_id IS NULL
         AND nullif(btrim(coalesce(g.rework_reference, '')), '') IS NULL
         AND EXISTS (SELECT 1 FROM public.job_order_send_entries e
                      WHERE e.job_order_id = jo.id AND e.status = 'Active'
                        AND e.work_order_id IS NOT DISTINCT FROM jo.work_order_id
                        AND e.work_order_operation_id IS NOT DISTINCT FROM jo.work_order_operation_id
                        AND e.vendor_id IS NOT DISTINCT FROM jo.vendor_id))
       OR EXISTS (SELECT 1 FROM public.job_order_send_entries e
                   WHERE e.id = g.source_sending_id AND e.job_order_id = jo.id AND e.status = 'Active'
                     AND e.work_order_id IS NOT DISTINCT FROM jo.work_order_id
                     AND e.work_order_operation_id IS NOT DISTINCT FROM jo.work_order_operation_id
                     AND e.vendor_id IS NOT DISTINCT FROM jo.vendor_id)
       OR (rs.id IS NOT NULL AND rs.job_order_id = jo.id
                     AND rs.work_order_id IS NOT DISTINCT FROM jo.work_order_id
                     AND rs.work_order_operation_id IS NOT DISTINCT FROM jo.work_order_operation_id
                     AND rs.vendor_id IS NOT DISTINCT FROM jo.vendor_id)
     )
   ORDER BY g.grn_date, g.grn_number, li.id;
$$;

-- 5. Send for Rework ---------------------------------------------------------------------------------------------------
-- p_sources: [{ "grn_line_id": "<uuid>", "qty": 2 }, ...]  (rows with a blank/zero qty are ignored)
CREATE OR REPLACE FUNCTION public.jo_rework_send(
  p_jo_id        uuid,
  p_sent_date    date,
  p_sources      jsonb,
  p_request_key  text,
  p_user_id      uuid,
  p_user_name    text
) RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_jo       public.job_orders%ROWTYPE;
  v_wo_stat  text;
  v_today    date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_existing public.job_order_rework_sendings%ROWTYPE;
  v_item     jsonb;
  v_ids      uuid[] := '{}';
  v_line_id  uuid;
  v_qty      numeric;
  v_el       record;
  v_total    numeric := 0;
  v_maxdate  date;
  v_seq      integer;
  v_ref      text;
  v_id       uuid;
  v_pairs    jsonb := '[]'::jsonb;
  v_p        jsonb;
BEGIN
  IF p_sources IS NULL OR jsonb_typeof(p_sources) <> 'array' THEN
    RAISE EXCEPTION 'Select the receipts to send for rework. Nothing was sent.';
  END IF;
  IF p_sent_date IS NULL THEN
    RAISE EXCEPTION 'Sent Date is required. Nothing was sent.';
  END IF;

  -- Serialises every sending / amendment of this Job Order (numbering and source quantities).
  SELECT * INTO v_jo FROM public.job_orders WHERE id = p_jo_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The Job Order was not found. Nothing was sent.';
  END IF;

  -- Double click / retry: return the sending that this submission already created.
  IF p_request_key IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.job_order_rework_sendings WHERE request_key = p_request_key;
    IF FOUND THEN
      RETURN jsonb_build_object('id', v_existing.id, 'rework_reference', v_existing.rework_reference,
                                'sent_qty', v_existing.sent_qty, 'sent_date', v_existing.sent_date, 'already_sent', true);
    END IF;
  END IF;

  IF lower(btrim(coalesce(v_jo.status, ''))) LIKE 'cancel%' THEN
    RAISE EXCEPTION 'This Job Order is Cancelled and cannot send rework. Nothing was sent.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.job_order_send_entries e WHERE e.job_order_id = v_jo.id AND e.status = 'Active') THEN
    RAISE EXCEPTION 'This Job Order has not been sent to the vendor, so it cannot send rework. Nothing was sent.';
  END IF;
  IF v_jo.work_order_id IS NULL OR v_jo.work_order_operation_id IS NULL OR v_jo.vendor_id IS NULL
     OR nullif(btrim(coalesce(v_jo.component_code, '')), '') IS NULL THEN
    RAISE EXCEPTION 'The Job Order is not fully linked to its Work Order, operation, vendor and component. Nothing was sent.';
  END IF;
  SELECT status INTO v_wo_stat FROM public.work_orders WHERE id = v_jo.work_order_id FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The linked Work Order was not found. Nothing was sent.';
  END IF;
  IF lower(btrim(coalesce(v_wo_stat, ''))) IN ('draft', 'on hold', 'cancelled', 'canceled') THEN
    RAISE EXCEPTION 'The linked Work Order is % and cannot send rework. Nothing was sent.', coalesce(v_wo_stat, 'not released');
  END IF;

  IF p_sent_date > v_today THEN
    RAISE EXCEPTION 'Sent Date cannot be a future date. Nothing was sent.';
  END IF;

  -- Collect and validate the requested rows.
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_sources) LOOP
    IF nullif(btrim(coalesce(v_item->>'grn_line_id', '')), '') IS NULL THEN
      RAISE EXCEPTION 'A source receipt line is missing. Nothing was sent.';
    END IF;
    v_line_id := (v_item->>'grn_line_id')::uuid;
    v_qty := coalesce(nullif(btrim(coalesce(v_item->>'qty', '')), '')::numeric, 0);
    IF v_qty < 0 THEN
      RAISE EXCEPTION 'Qty to Send cannot be negative. Nothing was sent.';
    END IF;
    IF v_qty <> round(v_qty, 3) THEN
      RAISE EXCEPTION 'Qty to Send can have at most 3 decimal places. Nothing was sent.';
    END IF;
    IF v_qty = 0 THEN
      CONTINUE;
    END IF;
    IF v_line_id = ANY (v_ids) THEN
      RAISE EXCEPTION 'The same source receipt line was selected twice. Nothing was sent.';
    END IF;
    v_ids := v_ids || v_line_id;
    v_pairs := v_pairs || jsonb_build_array(jsonb_build_object('line_id', v_line_id, 'qty', v_qty));
    v_total := v_total + v_qty;
  END LOOP;
  IF v_total <= 0 THEN
    RAISE EXCEPTION 'Enter a Qty to Send greater than zero for at least one receipt. Nothing was sent.';
  END IF;

  -- Lock the source lines in a fixed order, then re-check eligibility against their latest committed values.
  PERFORM 1 FROM public.grn_line_items WHERE id = ANY (v_ids) ORDER BY id FOR UPDATE;

  FOR v_p IN SELECT * FROM jsonb_array_elements(v_pairs) LOOP
    SELECT * INTO v_el FROM public.jo_rework_eligible_sources(p_jo_id) s WHERE s.grn_line_id = (v_p->>'line_id')::uuid;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'A selected receipt is not an eligible rework source of this Job Order, or has no unsent rework left. Nothing was sent.';
    END IF;
    IF (v_p->>'qty')::numeric > v_el.pending_qty THEN
      RAISE EXCEPTION 'Qty to Send for GRN % exceeds its Rework Pending Qty (%). Nothing was sent.', v_el.grn_number, v_el.pending_qty;
    END IF;
    IF v_maxdate IS NULL OR v_el.grn_date > v_maxdate THEN
      v_maxdate := v_el.grn_date;
    END IF;
  END LOOP;

  IF v_maxdate IS NOT NULL AND p_sent_date < v_maxdate THEN
    RAISE EXCEPTION 'Sent Date cannot be before the return date (%) of a selected source GRN. Nothing was sent.', to_char(v_maxdate, 'DD-Mon-YYYY');
  END IF;

  SELECT coalesce(max(rework_seq), 0) + 1 INTO v_seq FROM public.job_order_rework_sendings WHERE job_order_id = v_jo.id;
  v_ref := v_jo.jo_number || '/RW-' || lpad(v_seq::text, 2, '0');

  INSERT INTO public.job_order_rework_sendings (
    job_order_id, work_order_id, work_order_operation_id, vendor_id, component_code, uom,
    rework_seq, rework_reference, sent_date, sent_qty, request_key, created_by, created_by_name
  ) VALUES (
    v_jo.id, v_jo.work_order_id, v_jo.work_order_operation_id, v_jo.vendor_id, v_jo.component_code, v_jo.uom,
    v_seq, v_ref, p_sent_date, v_total, p_request_key, p_user_id, p_user_name
  ) RETURNING id INTO v_id;

  FOR v_p IN SELECT * FROM jsonb_array_elements(v_pairs) LOOP
    INSERT INTO public.job_order_rework_sources (rework_sending_id, grn_id, grn_line_id, qty)
    SELECT v_id, li.grn_id, li.id, (v_p->>'qty')::numeric
      FROM public.grn_line_items li WHERE li.id = (v_p->>'line_id')::uuid;
    UPDATE public.grn_line_items
       SET rework_sent_qty = coalesce(rework_sent_qty, 0) + (v_p->>'qty')::numeric
     WHERE id = (v_p->>'line_id')::uuid;
  END LOOP;

  RETURN jsonb_build_object('id', v_id, 'rework_reference', v_ref, 'sent_qty', v_total, 'sent_date', p_sent_date, 'already_sent', false);
END;
$$;

-- 6. Amend Rework Sending ----------------------------------------------------------------------------------------------
-- Only before any created (non-Draft) return GRN exists against the sending.
-- p_sources: [{ "source_id": "<job_order_rework_sources.id>", "qty": 3 }, ...]  (a missing row keeps its quantity)
CREATE OR REPLACE FUNCTION public.jo_rework_amend(
  p_rework_id           uuid,
  p_sent_date           date,
  p_sources             jsonb,
  p_reason              text,
  p_expected_amendments integer,
  p_user_id             uuid,
  p_user_name           text
) RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_jo_id    uuid;
  v_jo       public.job_orders%ROWTYPE;
  v_rw       public.job_order_rework_sendings%ROWTYPE;
  v_wo_stat  text;
  v_today    date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_src      record;
  v_new_qty  numeric;
  v_req      jsonb;
  v_avail    numeric;
  v_total    numeric := 0;
  v_changed  boolean := false;
  v_maxdate  date;
  v_prev     jsonb := '[]'::jsonb;
  v_next     jsonb := '[]'::jsonb;
  v_ids      uuid[];
  v_grn_no   text;
  v_grn_date date;
BEGIN
  IF nullif(btrim(coalesce(p_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Enter the reason for the correction. Nothing was changed.';
  END IF;
  IF p_sent_date IS NULL THEN
    RAISE EXCEPTION 'Sent Date is required. Nothing was changed.';
  END IF;
  IF p_sources IS NULL OR jsonb_typeof(p_sources) <> 'array' THEN
    RAISE EXCEPTION 'Source quantities are required. Nothing was changed.';
  END IF;

  SELECT job_order_id INTO v_jo_id FROM public.job_order_rework_sendings WHERE id = p_rework_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The rework sending was not found. Nothing was changed.';
  END IF;
  SELECT * INTO v_jo FROM public.job_orders WHERE id = v_jo_id FOR UPDATE;
  SELECT * INTO v_rw FROM public.job_order_rework_sendings WHERE id = p_rework_id FOR UPDATE;

  IF v_rw.amendment_count IS DISTINCT FROM coalesce(p_expected_amendments, -1) THEN
    RAISE EXCEPTION 'This sending was changed since you opened it. Close and reopen it, then try again. Nothing was changed.';
  END IF;
  IF lower(btrim(coalesce(v_jo.status, ''))) LIKE 'cancel%' THEN
    RAISE EXCEPTION 'This Job Order is Cancelled. Nothing was changed.';
  END IF;
  SELECT status INTO v_wo_stat FROM public.work_orders WHERE id = v_jo.work_order_id FOR SHARE;
  IF lower(btrim(coalesce(v_wo_stat, ''))) IN ('draft', 'on hold', 'cancelled', 'canceled') THEN
    RAISE EXCEPTION 'The linked Work Order is % and the sending cannot be amended. Nothing was changed.', coalesce(v_wo_stat, 'not released');
  END IF;

  -- A created return GRN (even a partial one) closes normal amendment. A Draft does not.
  IF EXISTS (SELECT 1 FROM public.grn g
              WHERE g.source_type = 'JO' AND g.source_sending_id = p_rework_id AND g.status <> 'Draft') THEN
    RAISE EXCEPTION 'A return GRN has already been created against this sending, so it can no longer be amended. Nothing was changed.';
  END IF;

  IF p_sent_date > v_today AND p_sent_date IS DISTINCT FROM v_rw.sent_date THEN
    RAISE EXCEPTION 'Sent Date cannot be a future date. Nothing was changed.';
  END IF;

  SELECT array_agg(grn_line_id ORDER BY grn_line_id) INTO v_ids FROM public.job_order_rework_sources WHERE rework_sending_id = p_rework_id;
  PERFORM 1 FROM public.grn_line_items WHERE id = ANY (v_ids) ORDER BY id FOR UPDATE;

  FOR v_src IN
    SELECT s.*, li.rework_qty AS line_rework_qty, coalesce(li.rework_sent_qty, 0) AS line_sent_qty
      FROM public.job_order_rework_sources s
      JOIN public.grn_line_items li ON li.id = s.grn_line_id
     WHERE s.rework_sending_id = p_rework_id
     ORDER BY s.grn_line_id
  LOOP
    SELECT g.grn_number, g.grn_date INTO v_grn_no, v_grn_date FROM public.grn g WHERE g.id = v_src.grn_id;

    SELECT x.value INTO v_req FROM jsonb_array_elements(p_sources) AS x(value) WHERE x.value->>'source_id' = v_src.id::text LIMIT 1;
    IF v_req IS NULL THEN
      v_new_qty := v_src.qty;
    ELSE
      v_new_qty := coalesce(nullif(btrim(coalesce(v_req->>'qty', '')), '')::numeric, 0);
    END IF;
    IF v_new_qty <= 0 THEN
      RAISE EXCEPTION 'Qty to Send for GRN % must be greater than zero. Nothing was changed.', v_grn_no;
    END IF;
    IF v_new_qty <> round(v_new_qty, 3) THEN
      RAISE EXCEPTION 'Qty to Send can have at most 3 decimal places. Nothing was changed.';
    END IF;

    -- The sending's own current allocation is replaced, not added to the availability check.
    v_avail := coalesce(v_src.line_rework_qty, 0) - v_src.line_sent_qty + v_src.qty;
    IF v_new_qty > v_avail THEN
      RAISE EXCEPTION 'Qty to Send for GRN % exceeds what is available (%). Nothing was changed.', v_grn_no, v_avail;
    END IF;

    IF v_maxdate IS NULL OR v_grn_date > v_maxdate THEN
      v_maxdate := v_grn_date;
    END IF;
    IF v_new_qty IS DISTINCT FROM v_src.qty THEN
      v_changed := true;
    END IF;
    v_total := v_total + v_new_qty;
    v_prev := v_prev || jsonb_build_array(jsonb_build_object('grn_number', v_grn_no, 'qty', v_src.qty));
    v_next := v_next || jsonb_build_array(jsonb_build_object('grn_number', v_grn_no, 'qty', v_new_qty));
  END LOOP;

  IF v_total <= 0 THEN
    RAISE EXCEPTION 'The sending needs a total quantity greater than zero. Nothing was changed.';
  END IF;
  IF p_sent_date IS DISTINCT FROM v_rw.sent_date THEN
    v_changed := true;
    IF v_maxdate IS NOT NULL AND p_sent_date < v_maxdate THEN
      RAISE EXCEPTION 'Sent Date cannot be before the return date (%) of a source GRN. Nothing was changed.', to_char(v_maxdate, 'DD-Mon-YYYY');
    END IF;
  END IF;
  IF NOT v_changed THEN
    RAISE EXCEPTION 'Nothing was changed: the Sent Date and quantities are the same as saved.';
  END IF;

  -- Apply: replace this sending's contribution on every source line.
  FOR v_src IN SELECT * FROM public.job_order_rework_sources WHERE rework_sending_id = p_rework_id LOOP
    SELECT x.value INTO v_req FROM jsonb_array_elements(p_sources) AS x(value) WHERE x.value->>'source_id' = v_src.id::text LIMIT 1;
    IF v_req IS NOT NULL THEN
      v_new_qty := (v_req->>'qty')::numeric;
      IF v_new_qty IS DISTINCT FROM v_src.qty THEN
        UPDATE public.grn_line_items
           SET rework_sent_qty = coalesce(rework_sent_qty, 0) - v_src.qty + v_new_qty
         WHERE id = v_src.grn_line_id;
        UPDATE public.job_order_rework_sources SET qty = v_new_qty WHERE id = v_src.id;
      END IF;
    END IF;
  END LOOP;

  UPDATE public.job_order_rework_sendings
     SET sent_qty = v_total, sent_date = p_sent_date, amendment_count = amendment_count + 1
   WHERE id = p_rework_id;

  INSERT INTO public.job_order_rework_amendments (
    rework_sending_id, amendment_no, reason, previous_details, amended_details, amended_by, amended_by_name
  ) VALUES (
    p_rework_id, v_rw.amendment_count + 1, btrim(p_reason),
    jsonb_build_object('sent_date', v_rw.sent_date, 'sent_qty', v_rw.sent_qty, 'sources', v_prev),
    jsonb_build_object('sent_date', p_sent_date, 'sent_qty', v_total, 'sources', v_next),
    p_user_id, p_user_name
  );

  RETURN jsonb_build_object('id', p_rework_id, 'rework_reference', v_rw.rework_reference,
                            'sent_qty', v_total, 'sent_date', p_sent_date, 'amendment_no', v_rw.amendment_count + 1);
END;
$$;
