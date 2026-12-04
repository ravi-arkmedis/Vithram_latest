-- ============================================================
-- 121_grn_qc_and_receive_into_stock.sql
-- Run manually in the Supabase SQL Editor AFTER 120_grn_item_lines_and_amendments.sql.
--
-- Adds:
--   1. grn_line_items.qc_remarks          - per-Item QC remarks (separate from GRN Receipt Remarks)
--   2. grn_line_items.stock_received_qty  - quantity already added to inventory for that Item line
--   3. grn.ready_for_stores               - Yes/No flag shown + filtered in the GRN list
--   4. grn_line_ready_qty()               - quantity of a line that is ready to add to inventory
--   5. Triggers that keep grn.ready_for_stores up to date automatically
--        (after Create GRN, after QC saves, after Receive into Stock, after amendments)
--   6. Trigger so an Item whose QC Required was missing becomes usable once the Item Master is fixed
--   7. grn_save_qc()                      - atomic QC save (per-Item results + one Inspector Name)
--   8. grn_receive_into_stock()           - atomic, duplicate-proof stock receipt
--
-- Safe to run more than once. Saving QC results never changes inventory;
-- only grn_receive_into_stock() does.
-- ============================================================

-- 1-3. Columns ---------------------------------------------------------------
ALTER TABLE public.grn_line_items ADD COLUMN IF NOT EXISTS qc_remarks         text;
ALTER TABLE public.grn_line_items ADD COLUMN IF NOT EXISTS stock_received_qty numeric(14,3) NOT NULL DEFAULT 0;

ALTER TABLE public.grn ADD COLUMN IF NOT EXISTS ready_for_stores boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_grn_ready_for_stores ON public.grn (ready_for_stores) WHERE ready_for_stores;

-- 4. Quantity of one Item line that is ready to add to inventory -------------
--   QC Required = No   -> Received Qty
--   QC Required = Yes  -> Accepted Qty, only after QC has recorded a result
--   QC Required missing-> 0 (never assumed to be No)
--   minus whatever was already added to inventory
CREATE OR REPLACE FUNCTION public.grn_line_ready_qty(
  p_qc_required       boolean,
  p_inspection_status text,
  p_received          numeric,
  p_accepted          numeric,
  p_stock_received    numeric
) RETURNS numeric
LANGUAGE sql IMMUTABLE
AS $$
  SELECT GREATEST(
    0,
    CASE
      WHEN p_qc_required IS FALSE THEN coalesce(p_received, 0)
      WHEN p_qc_required IS TRUE AND coalesce(p_inspection_status, 'Pending') <> 'Pending' THEN coalesce(p_accepted, 0)
      ELSE 0
    END - coalesce(p_stock_received, 0)
  );
$$;

-- 5. Ready for Stores flag ----------------------------------------------------
-- A GRN that was already posted to inventory by the old whole-GRN QC approval
-- (transaction type GRN_ACCEPTED) is never offered for Receive into Stock again.
CREATE OR REPLACE FUNCTION public.grn_refresh_ready_flag(p_grn_id uuid) RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_ready boolean;
BEGIN
  SELECT (
           g.status <> 'Draft'
           AND NOT EXISTS (
             SELECT 1 FROM public.stores_transactions st
              WHERE st.source_type = 'GRN'
                AND st.source_id::text = g.id::text
                AND st.transaction_type = 'GRN_ACCEPTED'
           )
           AND EXISTS (
             SELECT 1 FROM public.grn_line_items li
              WHERE li.grn_id = g.id
                AND public.grn_line_ready_qty(
                      li.qc_required, li.inspection_status, li.received_qty, li.accepted_qty, li.stock_received_qty
                    ) > 0
           )
         )
    INTO v_ready
    FROM public.grn g
   WHERE g.id = p_grn_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  UPDATE public.grn
     SET ready_for_stores = coalesce(v_ready, false)
   WHERE id = p_grn_id
     AND ready_for_stores IS DISTINCT FROM coalesce(v_ready, false);
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_grn_lines_refresh_ready() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.grn_refresh_ready_flag(OLD.grn_id);
    RETURN OLD;
  END IF;
  PERFORM public.grn_refresh_ready_flag(NEW.grn_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS grn_lines_refresh_ready ON public.grn_line_items;
CREATE TRIGGER grn_lines_refresh_ready
  AFTER INSERT OR UPDATE OR DELETE ON public.grn_line_items
  FOR EACH ROW EXECUTE FUNCTION public.trg_grn_lines_refresh_ready();

CREATE OR REPLACE FUNCTION public.trg_grn_status_refresh_ready() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM public.grn_refresh_ready_flag(NEW.id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS grn_status_refresh_ready ON public.grn;
CREATE TRIGGER grn_status_refresh_ready
  AFTER UPDATE OF status ON public.grn
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION public.trg_grn_status_refresh_ready();

-- 6. Missing QC Required on an Item line --------------------------------------
-- A line saved while the Item Master had no QC Required value stays "not set" (it is never
-- assumed to be No). Once the Item Master is corrected, untouched lines pick the value up.
-- Wrapped so it can never block an Item Master update.
CREATE OR REPLACE FUNCTION public.trg_inventory_qc_flag_to_grn_lines() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_flag boolean;
BEGIN
  BEGIN
    v_flag := CASE
      WHEN NEW.qc_required::text IN ('true', 't')  THEN true
      WHEN NEW.qc_required::text IN ('false', 'f') THEN false
      ELSE NULL
    END;
    IF v_flag IS NOT NULL THEN
      UPDATE public.grn_line_items li
         SET qc_required = v_flag
       WHERE li.qc_required IS NULL
         AND lower(btrim(li.item_code)) = lower(btrim(NEW.item_code))
         AND coalesce(li.stock_received_qty, 0) = 0
         AND coalesce(li.inspection_status, 'Pending') = 'Pending';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS inventory_qc_flag_to_grn_lines ON public.inventory_items;
CREATE TRIGGER inventory_qc_flag_to_grn_lines
  AFTER UPDATE OF qc_required ON public.inventory_items
  FOR EACH ROW WHEN (OLD.qc_required IS DISTINCT FROM NEW.qc_required)
  EXECUTE FUNCTION public.trg_inventory_qc_flag_to_grn_lines();

-- One-time catch-up for existing lines saved before the Item Master value was set.
UPDATE public.grn_line_items li
   SET qc_required = CASE WHEN m.qc_required::text IN ('true', 't') THEN true ELSE false END
  FROM public.inventory_items m
 WHERE li.qc_required IS NULL
   AND lower(btrim(li.item_code)) = lower(btrim(m.item_code))
   AND m.qc_required::text IN ('true', 't', 'false', 'f')
   AND coalesce(li.stock_received_qty, 0) = 0
   AND coalesce(li.inspection_status, 'Pending') = 'Pending';

-- 7. Save QC results ----------------------------------------------------------
-- p_lines: [{ id, accepted_qty, rejected_qty, qc_remarks }]
-- Never touches inventory. Locks the GRN row so it cannot race with Receive into Stock.
CREATE OR REPLACE FUNCTION public.grn_save_qc(
  p_grn_id         uuid,
  p_inspector_name text,
  p_lines          jsonb,
  p_user_id        uuid,
  p_user_name      text
) RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_grn      public.grn%ROWTYPE;
  v_line     public.grn_line_items%ROWTYPE;
  e          jsonb;
  v_acc      numeric;
  v_rej      numeric;
  v_status   text;
  v_tot_acc  numeric;
  v_tot_rej  numeric;
  v_qc_count integer;
  v_pending  integer;
BEGIN
  IF btrim(coalesce(p_inspector_name, '')) = '' THEN
    RAISE EXCEPTION 'Inspector Name is required.';
  END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Enter QC results for at least one item.';
  END IF;

  SELECT * INTO v_grn FROM public.grn WHERE id = p_grn_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GRN not found.';
  END IF;
  IF v_grn.status = 'Draft' THEN
    RAISE EXCEPTION 'A Draft GRN cannot be inspected. Create the GRN first.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.stores_transactions st
     WHERE st.source_type = 'GRN' AND st.source_id::text = v_grn.id::text AND st.transaction_type = 'GRN_ACCEPTED'
  ) THEN
    RAISE EXCEPTION 'This GRN was already accepted into inventory under the earlier process and cannot be inspected again.';
  END IF;

  FOR e IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    SELECT * INTO v_line
      FROM public.grn_line_items
     WHERE id = (e->>'id')::uuid AND grn_id = p_grn_id
       FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'An item line was not found on this GRN.';
    END IF;
    IF v_line.qc_required IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Item % does not require QC, so no QC result can be recorded for it.', v_line.item_code;
    END IF;

    IF coalesce(btrim(e->>'accepted_qty'), '') = '' OR coalesce(btrim(e->>'rejected_qty'), '') = '' THEN
      RAISE EXCEPTION 'Enter both Accepted Qty and Rejected Qty for %.', v_line.item_code;
    END IF;
    v_acc := (e->>'accepted_qty')::numeric;
    v_rej := (e->>'rejected_qty')::numeric;
    IF v_acc < 0 OR v_rej < 0 THEN
      RAISE EXCEPTION '%: quantities cannot be negative.', v_line.item_code;
    END IF;
    IF round(v_acc + v_rej, 3) <> round(coalesce(v_line.received_qty, 0), 3) THEN
      RAISE EXCEPTION '%: Accepted Qty + Rejected Qty must equal the Received Qty (%).',
        v_line.item_code, coalesce(v_line.received_qty, 0)::double precision;
    END IF;
    IF v_acc < coalesce(v_line.stock_received_qty, 0) THEN
      RAISE EXCEPTION '%: % has already been added to inventory, so Accepted Qty cannot be lower than that.',
        v_line.item_code, v_line.stock_received_qty::double precision;
    END IF;

    v_status := CASE
      WHEN v_rej = 0 THEN 'Accepted'
      WHEN v_acc = 0 THEN 'Rejected'
      ELSE 'Partially Accepted'
    END;

    UPDATE public.grn_line_items
       SET accepted_qty      = v_acc,
           rejected_qty      = v_rej,
           inspection_status = v_status,
           qc_remarks        = NULLIF(btrim(coalesce(e->>'qc_remarks', '')), '')
     WHERE id = v_line.id;
  END LOOP;

  SELECT coalesce(sum(accepted_qty) FILTER (WHERE coalesce(inspection_status, 'Pending') <> 'Pending'), 0),
         coalesce(sum(rejected_qty) FILTER (WHERE coalesce(inspection_status, 'Pending') <> 'Pending'), 0),
         count(*),
         count(*) FILTER (WHERE coalesce(inspection_status, 'Pending') = 'Pending')
    INTO v_tot_acc, v_tot_rej, v_qc_count, v_pending
    FROM public.grn_line_items
   WHERE grn_id = p_grn_id AND qc_required IS TRUE;

  UPDATE public.grn
     SET inspector_name  = btrim(p_inspector_name),
         accepted_qty    = v_tot_acc,
         rejected_qty    = v_tot_rej,
         inspection_date = CURRENT_DATE,
         status          = CASE WHEN v_qc_count > 0 AND v_pending = 0 THEN 'Inspected' ELSE status END,
         updated_by      = p_user_id
   WHERE id = p_grn_id;
END;
$$;

-- 8. Receive into Stock -------------------------------------------------------
-- Adds, in ONE transaction, every quantity that is currently ready on the GRN:
--   * locks the GRN row (two users / double clicks are serialised - the second one finds nothing ready)
--   * locks each Inventory Item row, increases current_stock
--   * writes one Stock History row (stores_transactions, type GRN_RECEIPT) per Item
--   * increases grn_line_items.stock_received_qty
-- Any failure rolls back everything, so there is never an unmatched inventory update.
-- p_expected: [{ line_id, qty }] - what the user saw on screen; if it no longer matches, nothing is added.
CREATE OR REPLACE FUNCTION public.grn_receive_into_stock(
  p_grn_id      uuid,
  p_destination text,
  p_expected    jsonb,
  p_user_id     uuid,
  p_user_name   text
) RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_grn     public.grn%ROWTYPE;
  v_line    public.grn_line_items%ROWTYPE;
  v_dest    text;
  v_ready   numeric;
  v_exp     numeric;
  v_inv_id  uuid;
  v_inv_nm  text;
  v_before  numeric;
  v_after   numeric;
  v_added   jsonb := '[]'::jsonb;
  v_any     boolean := false;
BEGIN
  SELECT * INTO v_grn FROM public.grn WHERE id = p_grn_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GRN not found.';
  END IF;
  IF v_grn.status = 'Draft' THEN
    RAISE EXCEPTION 'A Draft GRN cannot be received into stock. Create the GRN first.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.stores_transactions st
     WHERE st.source_type = 'GRN' AND st.source_id::text = v_grn.id::text AND st.transaction_type = 'GRN_ACCEPTED'
  ) THEN
    RAISE EXCEPTION 'This GRN was already accepted into inventory under the earlier process.';
  END IF;

  v_dest := coalesce(nullif(btrim(p_destination), ''), 'Stores');

  FOR v_line IN
    SELECT * FROM public.grn_line_items WHERE grn_id = p_grn_id ORDER BY lower(btrim(item_code)), id
  LOOP
    v_ready := public.grn_line_ready_qty(
      v_line.qc_required, v_line.inspection_status, v_line.received_qty, v_line.accepted_qty, v_line.stock_received_qty
    );

    IF p_expected IS NOT NULL AND jsonb_typeof(p_expected) = 'array' THEN
      SELECT coalesce(sum((x->>'qty')::numeric), 0) INTO v_exp
        FROM jsonb_array_elements(p_expected) x
       WHERE (x->>'line_id')::uuid = v_line.id;
      IF round(v_exp, 3) <> round(v_ready, 3) THEN
        RAISE EXCEPTION 'The quantities ready for this GRN changed after you opened it (another user or QC may have updated it). Nothing was added - reload the GRN and try again.';
      END IF;
    END IF;

    IF v_ready <= 0 THEN
      CONTINUE;
    END IF;

    SELECT id, item_name, coalesce(current_stock, 0)
      INTO v_inv_id, v_inv_nm, v_before
      FROM public.inventory_items
     WHERE lower(btrim(item_code)) = lower(btrim(v_line.item_code))
     ORDER BY id
     LIMIT 1
       FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Item % was not found in Inventory Items, so it cannot be received into stock.', v_line.item_code;
    END IF;

    v_after := v_before + v_ready;

    UPDATE public.inventory_items SET current_stock = v_after WHERE id = v_inv_id;

    INSERT INTO public.stores_transactions (
      transaction_type, inventory_item_id, item_code, item_name, uom,
      qty_change, stock_before, stock_after,
      source_type, source_id, source_reference_no,
      store_location, remarks, transaction_date, created_by
    ) VALUES (
      'GRN_RECEIPT', v_inv_id, v_line.item_code, coalesce(v_line.item_name, v_inv_nm), v_line.uom,
      v_ready, v_before, v_after,
      'GRN', v_grn.id, coalesce(nullif(v_grn.grn_number, ''), v_grn.source_reference_no),
      v_dest,
      'Received into stock from GRN ' || coalesce(v_grn.grn_number, '') ||
        CASE WHEN v_grn.source_reference_no IS NOT NULL THEN ' (PO ' || v_grn.source_reference_no || ')' ELSE '' END ||
        CASE WHEN p_user_name IS NOT NULL THEN ' by ' || p_user_name ELSE '' END,
      CURRENT_DATE, p_user_id
    );

    UPDATE public.grn_line_items
       SET stock_received_qty = coalesce(stock_received_qty, 0) + v_ready
     WHERE id = v_line.id;

    v_any := true;
    v_added := v_added || jsonb_build_object(
      'line_id', v_line.id, 'item_code', v_line.item_code, 'qty', v_ready,
      'stock_before', v_before, 'stock_after', v_after, 'destination', v_dest
    );
  END LOOP;

  IF NOT v_any THEN
    RAISE EXCEPTION 'Nothing is ready to add to inventory on this GRN.';
  END IF;

  UPDATE public.grn SET updated_by = p_user_id WHERE id = p_grn_id;

  RETURN v_added;
END;
$$;

-- Catch-up: set Ready for Stores correctly for every existing GRN.
SELECT public.grn_refresh_ready_flag(id) FROM public.grn;
