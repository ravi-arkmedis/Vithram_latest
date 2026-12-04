-- 182: Job Order Release & Send posting + mistaken-send cancellation (atomic).
-- Run manually in the Supabase SQL editor. Safe to re-run. Run AFTER 158, 168, 175-181.
--
-- What this adds (all additive; no existing table, column, function or trigger is altered):
--   1. job_order_send_entries     ONE vendor-tracking entry per successful Release & Send: the full JO Qty in the
--                                 component UOM, Sent Date/time/user, status Active -> Cancelled (kept for history).
--   2. job_order_send_postings    one row per Stores-issued material line sent with that JO: the exact stock effect
--                                 (Current Stock and WO-linked Reserved Stock reduced by the issued quantity, in the
--                                 material's own UOM). Status Posted -> Reversed (kept for history).
--   3. jo_release_and_send()      ONE locked transaction: revalidates the saved Draft, rechecks every Stores-issued source
--                                 (not already sent elsewhere, nothing returned / pending return, stock and reservation
--                                 still sufficient), posts the stock effect once, creates the vendor-tracking entry and
--                                 marks the JO Released with the automatic Sent Date and actual user/time.
--                                 Any failing check rolls back everything. A repeat call on an already-sent JO posts nothing.
--   4. jo_cancel_sent()           ONE locked transaction for cancelling a mistaken Release & Send: reverses ONLY that
--                                 JO's postings once (Current Stock and Reserved Stock restored), marks its send entry
--                                 Cancelled and the JO Cancelled with reason, user and time. The Stores-to-Production
--                                 issue itself is never undone. A repeat call posts nothing.
--
-- Not changed: Stores issue / return functions (158, 168-174), inventory_source_reserved_qty(), the per-source balance view,
-- GRN / QC / Raw Material Testing, Work Order tables, Job Order Draft saving.
-- Per-source balances keep counting the sent quantity as issued (Free = Received - Issued is unchanged); only the item-level
-- Current Stock and Reserved Stock are reduced, which is the approved custody effect of sending.

-- 1. Vendor-tracking entry --------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.job_order_send_entries (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_order_id             uuid NOT NULL,
  work_order_id            uuid,
  work_order_operation_id  uuid,
  vendor_id                uuid,
  qty                      numeric(18,3) NOT NULL CHECK (qty > 0),
  uom                      text,
  status                   text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Cancelled')),
  sent_at                  timestamptz NOT NULL DEFAULT now(),
  sent_by                  uuid,
  cancelled_at             timestamptz,
  cancelled_by             uuid,
  cancel_reason            text
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_jo_send_entries_active
  ON public.job_order_send_entries (job_order_id) WHERE status = 'Active';
CREATE INDEX IF NOT EXISTS idx_jo_send_entries_jo ON public.job_order_send_entries (job_order_id);

-- 2. Stock postings ---------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.job_order_send_postings (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  send_entry_id         uuid NOT NULL REFERENCES public.job_order_send_entries(id),
  job_order_id          uuid NOT NULL,
  stores_issue_line_id  uuid NOT NULL,
  material_issue_id     uuid,
  stock_source_id       uuid,
  inventory_item_id     uuid NOT NULL,
  qty                   numeric(18,3) NOT NULL CHECK (qty > 0),
  uom                   text,
  status                text NOT NULL DEFAULT 'Posted' CHECK (status IN ('Posted', 'Reversed')),
  posted_at             timestamptz NOT NULL DEFAULT now(),
  posted_by             uuid,
  reversed_at           timestamptz,
  reversed_by           uuid
);

-- A Stores issue line can be committed to only one active (non-reversed) sending at a time.
CREATE UNIQUE INDEX IF NOT EXISTS uq_jo_send_postings_line_active
  ON public.job_order_send_postings (stores_issue_line_id) WHERE status = 'Posted';
CREATE INDEX IF NOT EXISTS idx_jo_send_postings_jo ON public.job_order_send_postings (job_order_id);

ALTER TABLE public.job_order_send_entries  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_order_send_postings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_jo_send_entries"  ON public.job_order_send_entries;
DROP POLICY IF EXISTS "auth_read_jo_send_postings" ON public.job_order_send_postings;
CREATE POLICY "auth_read_jo_send_entries"  ON public.job_order_send_entries  FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_read_jo_send_postings" ON public.job_order_send_postings FOR SELECT TO authenticated USING (true);

-- 3. Release & Send ---------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.jo_release_and_send(
  p_jo_id   uuid,
  p_user_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_jo       public.job_orders%ROWTYPE;
  v_wo_stat  text;
  v_entry_id uuid;
  v_now      timestamptz := now();
  v_sent     date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_line     record;
  v_mi       public.inventory_material_issues%ROWTYPE;
  v_cur      numeric;
  v_res      numeric;
  v_posted   integer := 0;
BEGIN
  SELECT * INTO v_jo FROM public.job_orders WHERE id = p_jo_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The Job Order was not found. Nothing was sent.';
  END IF;

  -- A repeat / duplicate click on an already-sent JO posts nothing and keeps the original Sent Date.
  IF lower(btrim(coalesce(v_jo.status, 'draft'))) <> 'draft' THEN
    IF v_jo.sent_date IS NOT NULL AND lower(btrim(v_jo.status)) <> 'cancelled' THEN
      RETURN jsonb_build_object('already_sent', true, 'sent_date', v_jo.sent_date, 'sent_at', v_jo.sent_at);
    END IF;
    RAISE EXCEPTION 'This Job Order is % and cannot be released and sent. Nothing was sent.', coalesce(v_jo.status, 'not a Draft');
  END IF;

  IF v_jo.jo_date IS NULL THEN
    RAISE EXCEPTION 'Enter the JO Date before Release & Send. Nothing was sent.';
  END IF;
  IF v_jo.expected_return_date IS NULL THEN
    RAISE EXCEPTION 'Enter the Expected Return Date before Release & Send. Nothing was sent.';
  END IF;
  IF v_jo.vendor_id IS NULL THEN
    RAISE EXCEPTION 'Select a Vendor before Release & Send. Nothing was sent.';
  END IF;
  IF nullif(btrim(coalesce(v_jo.vendor_work_centre, '')), '') IS NULL THEN
    RAISE EXCEPTION 'The operation has no Vendor Work Centre. Nothing was sent.';
  END IF;
  IF coalesce(v_jo.job_order_qty, 0) <= 0 THEN
    RAISE EXCEPTION 'JO Qty must be greater than zero before Release & Send. Nothing was sent.';
  END IF;

  IF v_jo.work_order_id IS NOT NULL THEN
    SELECT status INTO v_wo_stat FROM public.work_orders WHERE id = v_jo.work_order_id FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The linked Work Order was not found. Nothing was sent.';
    END IF;
    IF lower(btrim(coalesce(v_wo_stat, ''))) IN ('draft', 'on hold', 'cancelled', 'canceled') THEN
      RAISE EXCEPTION 'The linked Work Order is % and cannot send a Job Order. Nothing was sent.', coalesce(v_wo_stat, 'not released');
    END IF;
  END IF;

  INSERT INTO public.job_order_send_entries (
    job_order_id, work_order_id, work_order_operation_id, vendor_id, qty, uom, status, sent_at, sent_by
  ) VALUES (
    v_jo.id, v_jo.work_order_id, v_jo.work_order_operation_id, v_jo.vendor_id,
    round(v_jo.job_order_qty, 3), v_jo.uom, 'Active', v_now, p_user_id
  ) RETURNING id INTO v_entry_id;

  -- Stores-issued material lines of this JO, locked in a fixed order so competing sends cannot deadlock.
  FOR v_line IN
    SELECT l.id AS line_id, l.inventory_item_id, l.issued_qty, l.uom, l.material_issue_id, l.stock_source_id, l.item_code
      FROM public.job_order_materials m
      JOIN public.stores_wo_issue_lines l ON l.id = m.stores_issue_line_id
     WHERE m.job_order_id = v_jo.id
       AND m.stores_issue_line_id IS NOT NULL
     ORDER BY l.inventory_item_id, l.id
  LOOP
    IF v_line.material_issue_id IS NULL THEN
      RAISE EXCEPTION 'Material % has no Stores reservation. Nothing was sent.', coalesce(v_line.item_code, '');
    END IF;

    SELECT * INTO v_mi FROM public.inventory_material_issues WHERE id = v_line.material_issue_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The Stores reservation of % was not found. Nothing was sent.', coalesce(v_line.item_code, 'a material');
    END IF;
    IF v_mi.work_order_id IS DISTINCT FROM v_jo.work_order_id THEN
      RAISE EXCEPTION 'The Stores issue of % belongs to a different Work Order. Nothing was sent.', coalesce(v_line.item_code, 'a material');
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.job_order_send_postings p
       WHERE p.stores_issue_line_id = v_line.line_id AND p.status = 'Posted'
    ) THEN
      RAISE EXCEPTION 'Material % has already been sent on another Job Order. Nothing was sent.', coalesce(v_line.item_code, '');
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.inventory_material_returns r
       WHERE r.issue_id = v_mi.id
         AND r.status IN ('Accepted', 'Submitted', 'Sent Back for Correction')
    ) THEN
      RAISE EXCEPTION 'Material % has been returned to Stores or is pending return. Nothing was sent.', coalesce(v_line.item_code, '');
    END IF;

    SELECT coalesce(current_stock, 0), coalesce(reserved_stock, 0)
      INTO v_cur, v_res
      FROM public.inventory_items
     WHERE id = v_line.inventory_item_id
       FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The inventory item of % was not found. Nothing was sent.', coalesce(v_line.item_code, 'a material');
    END IF;
    IF round(v_cur, 3) < round(v_line.issued_qty, 3) OR round(v_res, 3) < round(v_line.issued_qty, 3) THEN
      RAISE EXCEPTION 'Current or Reserved Stock of % is lower than the issued quantity %. Nothing was sent.',
        coalesce(v_line.item_code, 'a material'), round(v_line.issued_qty, 3);
    END IF;

    UPDATE public.inventory_items
       SET current_stock   = v_cur - v_line.issued_qty,
           reserved_stock  = v_res - v_line.issued_qty,
           available_stock = greatest(0, (v_cur - v_line.issued_qty) - (v_res - v_line.issued_qty))
     WHERE id = v_line.inventory_item_id;

    INSERT INTO public.job_order_send_postings (
      send_entry_id, job_order_id, stores_issue_line_id, material_issue_id, stock_source_id,
      inventory_item_id, qty, uom, status, posted_at, posted_by
    ) VALUES (
      v_entry_id, v_jo.id, v_line.line_id, v_line.material_issue_id, v_line.stock_source_id,
      v_line.inventory_item_id, round(v_line.issued_qty, 3), v_line.uom, 'Posted', v_now, p_user_id
    );
    v_posted := v_posted + 1;
  END LOOP;

  UPDATE public.job_orders
     SET status      = 'Released',
         released_at = v_now,
         released_by = p_user_id,
         sent_at     = v_now,
         sent_by     = p_user_id,
         sent_date   = v_sent
   WHERE id = v_jo.id;

  RETURN jsonb_build_object(
    'already_sent', false, 'sent_date', v_sent, 'sent_at', v_now,
    'send_entry_id', v_entry_id, 'material_lines_posted', v_posted
  );
END;
$$;

REVOKE ALL ON FUNCTION public.jo_release_and_send(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.jo_release_and_send(uuid, uuid) TO service_role;

-- 4. Cancel a mistaken Release & Send ---------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.jo_cancel_sent(
  p_jo_id   uuid,
  p_user_id uuid,
  p_reason  text
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_jo       public.job_orders%ROWTYPE;
  v_entry    public.job_order_send_entries%ROWTYPE;
  v_post     record;
  v_cur      numeric;
  v_res      numeric;
  v_now      timestamptz := now();
  v_returns  bigint := 0;
  v_reversed integer := 0;
BEGIN
  IF nullif(btrim(coalesce(p_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'A cancellation reason is required. Nothing was cancelled.';
  END IF;

  SELECT * INTO v_jo FROM public.job_orders WHERE id = p_jo_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The Job Order was not found. Nothing was cancelled.';
  END IF;

  IF lower(btrim(coalesce(v_jo.status, ''))) = 'cancelled' THEN
    RETURN jsonb_build_object('already_cancelled', true, 'reversed_lines', 0);
  END IF;
  IF v_jo.sent_date IS NULL THEN
    RAISE EXCEPTION 'This Job Order has not been sent. Nothing was cancelled.';
  END IF;
  IF lower(btrim(coalesce(v_jo.status, ''))) IN ('completed', 'closed', 'received') THEN
    RAISE EXCEPTION 'A % Job Order cannot be cancelled. Nothing was cancelled.', v_jo.status;
  END IF;

  -- A dependent GRN / QC / return record that appeared after the form was opened blocks the cancellation.
  IF to_regclass('public.jo_vendor_returns') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM public.jo_vendor_returns WHERE job_order_id = $1' INTO v_returns USING v_jo.id;
    IF v_returns > 0 THEN
      RAISE EXCEPTION 'This Job Order has vendor return records, so it cannot be cancelled as a mistaken send. Nothing was cancelled.';
    END IF;
  END IF;

  SELECT * INTO v_entry FROM public.job_order_send_entries
   WHERE job_order_id = v_jo.id AND status = 'Active' FOR UPDATE;

  IF FOUND THEN
    FOR v_post IN
      SELECT * FROM public.job_order_send_postings
       WHERE send_entry_id = v_entry.id AND status = 'Posted'
       ORDER BY inventory_item_id, id
    LOOP
      SELECT coalesce(current_stock, 0), coalesce(reserved_stock, 0)
        INTO v_cur, v_res
        FROM public.inventory_items
       WHERE id = v_post.inventory_item_id
         FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'The inventory item of a sent material was not found. Nothing was cancelled.';
      END IF;

      UPDATE public.inventory_items
         SET current_stock   = v_cur + v_post.qty,
             reserved_stock  = v_res + v_post.qty,
             available_stock = greatest(0, (v_cur + v_post.qty) - (v_res + v_post.qty))
       WHERE id = v_post.inventory_item_id;

      UPDATE public.job_order_send_postings
         SET status = 'Reversed', reversed_at = v_now, reversed_by = p_user_id
       WHERE id = v_post.id;
      v_reversed := v_reversed + 1;
    END LOOP;

    UPDATE public.job_order_send_entries
       SET status = 'Cancelled', cancelled_at = v_now, cancelled_by = p_user_id, cancel_reason = btrim(p_reason)
     WHERE id = v_entry.id;
  END IF;

  UPDATE public.job_orders
     SET status        = 'Cancelled',
         cancel_reason = btrim(p_reason),
         cancelled_at  = v_now,
         cancelled_by  = p_user_id
   WHERE id = v_jo.id;

  RETURN jsonb_build_object('already_cancelled', false, 'reversed_lines', v_reversed);
END;
$$;

REVOKE ALL ON FUNCTION public.jo_cancel_sent(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.jo_cancel_sent(uuid, uuid, text) TO service_role;
