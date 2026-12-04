-- 200: Inventory source-linked stock + source-allocated Correct Stock.
-- Run manually in the Supabase SQL editor. Safe to re-run. Run AFTER 158, 159, 182.
--
-- Why: Item-level Current / Reserved Stock already changes when (a) a Job Order is Released & Sent (script 182
-- reduces Current AND Reserved by the issued quantity) and (b) Correct Stock is posted. Neither effect was linked to
-- a receipt source, so the per-receipt balances (script 159 view) overstated Current by the sent quantity and by every
-- corrected-away quantity, and could not reconcile to the item totals.
--
-- What this adds (additive; no existing table, column, function or trigger is altered or dropped):
--   1. inventory_stock_correction_allocations  new Correct Stock postings record WHICH source gains / loses the quantity.
--   2. Helper functions that read only saved events:
--        inventory_source_sent_qty()              Posted Job Order sends (script 182) from that receipt source.
--        inventory_source_allocated_qty()         signed sum of new Correct Stock allocations to that source.
--        inventory_source_legacy_correction_qty() older corrections that have no allocation row. Attributed ONLY when the
--                                                 saved events prove it: the correction is a reduction, exactly one receipt
--                                                 source existed when it was posted, and the whole stock before it
--                                                 (previous_stock) fitted inside that one source. Otherwise 0 (unattributed).
--      The older correction rows themselves are never edited.
--   3. inventory_stock_source_balances re-created with ALL existing columns unchanged and new columns APPENDED:
--        sent_qty, correction_qty, eff_current_qty, eff_reserved_qty, eff_available_qty, reservation_shortfall.
--      Existing consumers (Stores pickers) keep reading current_qty / reserved_qty / available_qty exactly as before.
--   4. inventory_correct_stock_with_allocations()  ONE locked transaction: validates the per-source allocation, posts the
--      stock_correction transaction exactly like the existing route, updates item Current / Available (Reserved is never
--      changed), and stores the allocation rows. A repeated request_key posts nothing.
--   5. Trigger guard on inventory_material_issues INSERT: a Stores issue cannot take more from a source than its effective
--      free quantity when that source has a correction against it. Sources with no correction behave exactly as before.
--
-- Not built here (their producers do not exist yet): OC / BOM-line reservations, Reservation Transfer, Assembly Issue.

-- 1. Correction allocations -------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inventory_stock_correction_allocations (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  correction_txn_id  uuid NOT NULL,
  inventory_item_id  uuid NOT NULL,
  stock_source_id    uuid,
  allocation_kind    text NOT NULL CHECK (allocation_kind IN ('receipt', 'opening')),
  qty_change         numeric(18,3) NOT NULL CHECK (qty_change <> 0),
  request_key        text,
  created_by         uuid,
  created_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT correction_alloc_source_matches_kind CHECK (
    (allocation_kind = 'receipt' AND stock_source_id IS NOT NULL) OR
    (allocation_kind = 'opening' AND stock_source_id IS NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_correction_alloc_txn_source
  ON public.inventory_stock_correction_allocations (correction_txn_id, coalesce(stock_source_id, '00000000-0000-0000-0000-000000000000'::uuid));
CREATE INDEX IF NOT EXISTS idx_correction_alloc_source ON public.inventory_stock_correction_allocations (stock_source_id);
CREATE INDEX IF NOT EXISTS idx_correction_alloc_item   ON public.inventory_stock_correction_allocations (inventory_item_id);
CREATE INDEX IF NOT EXISTS idx_correction_alloc_key    ON public.inventory_stock_correction_allocations (request_key) WHERE request_key IS NOT NULL;

ALTER TABLE public.inventory_stock_correction_allocations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_correction_alloc" ON public.inventory_stock_correction_allocations;
CREATE POLICY "auth_read_correction_alloc" ON public.inventory_stock_correction_allocations FOR SELECT TO authenticated USING (true);

-- 2. Read-only helpers --------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.inventory_source_sent_qty(p_source_id uuid)
RETURNS numeric LANGUAGE sql STABLE AS $$
  SELECT coalesce(sum(p.qty), 0)
    FROM public.job_order_send_postings p
   WHERE p.stock_source_id = p_source_id AND p.status = 'Posted';
$$;

CREATE OR REPLACE FUNCTION public.inventory_source_allocated_qty(p_source_id uuid)
RETURNS numeric LANGUAGE sql STABLE AS $$
  SELECT coalesce(sum(a.qty_change), 0)
    FROM public.inventory_stock_correction_allocations a
   WHERE a.stock_source_id = p_source_id;
$$;

CREATE OR REPLACE FUNCTION public.inventory_source_legacy_correction_qty(p_source_id uuid)
RETURNS numeric LANGUAGE sql STABLE AS $$
  SELECT greatest(
           coalesce(sum(t.quantity_change), 0),
           -(SELECT s0.posted_qty FROM public.inventory_stock_sources s0 WHERE s0.id = p_source_id)
         )
    FROM public.inventory_stock_sources s
    JOIN public.inventory_stock_transactions t
      ON t.item_id = s.inventory_item_id
     AND t.transaction_type = 'stock_correction'
     AND t.quantity_change < 0
     AND t.created_at > s.posted_at
     AND coalesce(t.previous_stock, 0) <= s.posted_qty
     AND s.posted_qty >= -t.quantity_change
     AND NOT EXISTS (SELECT 1 FROM public.inventory_stock_correction_allocations a WHERE a.correction_txn_id = t.id)
     AND (SELECT count(*) FROM public.inventory_stock_sources s2
           WHERE s2.inventory_item_id = s.inventory_item_id AND s2.posted_at < t.created_at) = 1
   WHERE s.id = p_source_id;
$$;

-- 3. Balances view: existing columns untouched, new columns appended ----------------------------------------------------
-- The view uses s.*, and this script adds columns to inventory_stock_sources, so column positions shift and
-- CREATE OR REPLACE fails (42P16). Drop and re-create it, exactly as script 159 did. No objects depend on the view.
DROP VIEW IF EXISTS public.inventory_stock_source_balances;
CREATE VIEW public.inventory_stock_source_balances AS
SELECT s.*,
       s.posted_qty                                                        AS current_qty,
       public.inventory_source_reserved_qty(s.id)                          AS reserved_qty,
       s.posted_qty - public.inventory_source_reserved_qty(s.id)           AS available_qty,
       hs.material_qty                                                     AS original_material_qty,
       CASE
         WHEN li.qc_required IS TRUE AND s.testing_entry_id IS NULL
           THEN 'Raw Material Testing link unavailable'
       END                                                                 AS link_gap,
       public.inventory_source_sent_qty(s.id)                              AS sent_qty,
       public.inventory_source_allocated_qty(s.id)
         + public.inventory_source_legacy_correction_qty(s.id)             AS correction_qty,
       s.posted_qty
         + public.inventory_source_allocated_qty(s.id)
         + public.inventory_source_legacy_correction_qty(s.id)
         - public.inventory_source_sent_qty(s.id)                          AS eff_current_qty,
       public.inventory_source_reserved_qty(s.id)
         - public.inventory_source_sent_qty(s.id)                          AS eff_reserved_qty,
       greatest(0,
         (s.posted_qty + public.inventory_source_allocated_qty(s.id)
            + public.inventory_source_legacy_correction_qty(s.id) - public.inventory_source_sent_qty(s.id))
         - (public.inventory_source_reserved_qty(s.id) - public.inventory_source_sent_qty(s.id)))
                                                                           AS eff_available_qty,
       greatest(0,
         (public.inventory_source_reserved_qty(s.id) - public.inventory_source_sent_qty(s.id))
         - (s.posted_qty + public.inventory_source_allocated_qty(s.id)
            + public.inventory_source_legacy_correction_qty(s.id) - public.inventory_source_sent_qty(s.id)))
                                                                           AS reservation_shortfall
  FROM public.inventory_stock_sources s
  LEFT JOIN public.grn_line_items li        ON li.id = s.grn_line_item_id
  LEFT JOIN public.grn_line_heat_sources hs ON hs.id = s.heat_source_id;

-- 4. Correct Stock with per-source allocation -----------------------------------------------------------------------------
-- p_allocations: [{ "kind": "receipt" | "opening", "stock_source_id": "<uuid>" | null, "qty": <positive number> }, ...]
CREATE OR REPLACE FUNCTION public.inventory_correct_stock_with_allocations(
  p_item_id     uuid,
  p_actual      numeric,
  p_reason      text,
  p_date        date,
  p_user_id     uuid,
  p_allocations jsonb,
  p_request_key text
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_cur       numeric;
  v_res       numeric;
  v_status    text;
  v_diff      numeric;
  v_sign      integer;
  v_after     numeric;
  v_txn_id    uuid;
  v_alloc     record;
  v_src       record;
  v_total     numeric := 0;
  v_src_sum   numeric;
  v_non_src   numeric;
  v_shortfall numeric;
BEGIN
  IF nullif(btrim(coalesce(p_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Reason for Correction is required. Nothing was posted.';
  END IF;
  IF p_actual IS NULL OR p_actual < 0 THEN
    RAISE EXCEPTION 'Actual Physical Stock must be zero or more. Nothing was posted.';
  END IF;

  IF p_request_key IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.inventory_stock_correction_allocations WHERE request_key = p_request_key
  ) THEN
    RETURN jsonb_build_object('already_posted', true);
  END IF;

  SELECT coalesce(current_stock, 0), coalesce(reserved_stock, 0), status
    INTO v_cur, v_res, v_status
    FROM public.inventory_items WHERE id = p_item_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The Item was not found. Nothing was posted.';
  END IF;
  IF lower(coalesce(v_status, '')) = 'inactive' THEN
    RAISE EXCEPTION 'Reactivate the Item before correcting its stock. Nothing was posted.';
  END IF;

  v_after := round(p_actual, 3);
  v_diff  := round(v_after - v_cur, 3);
  v_sign  := sign(v_diff)::integer;

  IF v_diff <> 0 THEN
    IF p_allocations IS NULL OR jsonb_typeof(p_allocations) <> 'array' OR jsonb_array_length(p_allocations) = 0 THEN
      RAISE EXCEPTION 'Choose the stock source for the correction. Nothing was posted.';
    END IF;

    SELECT coalesce(sum(round((e->>'qty')::numeric, 3)), 0) INTO v_total
      FROM jsonb_array_elements(p_allocations) e;
    IF v_total <> abs(v_diff) THEN
      RAISE EXCEPTION 'The allocated quantity (%) must equal the correction difference (%). Nothing was posted.', v_total, abs(v_diff);
    END IF;
  END IF;

  INSERT INTO public.inventory_stock_transactions (
    item_id, transaction_type, transaction_date, quantity_change, previous_stock, resulting_stock, reason, created_by
  ) VALUES (
    p_item_id, 'stock_correction', p_date, v_diff, v_cur, v_after, btrim(p_reason), p_user_id
  ) RETURNING id INTO v_txn_id;

  IF v_diff <> 0 THEN
    FOR v_alloc IN
      SELECT e->>'kind' AS kind,
             nullif(e->>'stock_source_id', '')::uuid AS source_id,
             sum(round((e->>'qty')::numeric, 3)) AS qty
        FROM jsonb_array_elements(p_allocations) e
       GROUP BY 1, 2
       ORDER BY 2 NULLS LAST
    LOOP
      IF v_alloc.qty IS NULL OR v_alloc.qty <= 0 THEN
        RAISE EXCEPTION 'Every allocated quantity must be greater than zero. Nothing was posted.';
      END IF;

      IF v_alloc.kind = 'receipt' THEN
        IF v_alloc.source_id IS NULL THEN
          RAISE EXCEPTION 'A receipt allocation needs a stock source. Nothing was posted.';
        END IF;
        PERFORM 1 FROM public.inventory_stock_sources
         WHERE id = v_alloc.source_id AND inventory_item_id = p_item_id FOR UPDATE;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'A selected stock source does not belong to this Item. Nothing was posted.';
        END IF;
        SELECT * INTO v_src FROM public.inventory_stock_source_balances WHERE id = v_alloc.source_id;

        IF v_sign < 0 THEN
          IF v_alloc.qty > round(v_src.eff_current_qty, 3) THEN
            RAISE EXCEPTION 'Source % has only % remaining, so % cannot be removed from it. Nothing was posted.',
              coalesce(v_src.grn_number, 'receipt'), round(v_src.eff_current_qty, 3), v_alloc.qty;
          END IF;
        ELSE
          IF v_src.link_gap IS NOT NULL THEN
            RAISE EXCEPTION 'Source % has no Raw Material Testing link, so stock cannot be added to it. Nothing was posted.',
              coalesce(v_src.grn_number, 'receipt');
          END IF;
          IF v_src.original_material_qty IS NOT NULL
             AND round(v_src.eff_current_qty, 3) + v_alloc.qty > round(v_src.original_material_qty, 3) THEN
            RAISE EXCEPTION 'Adding % to heat % would exceed its original Material Qty of %. Nothing was posted.',
              v_alloc.qty, coalesce(v_src.heat_no, ''), round(v_src.original_material_qty, 3);
          END IF;
        END IF;
      ELSIF v_alloc.kind = 'opening' THEN
        SELECT coalesce(sum(eff_current_qty), 0) INTO v_src_sum
          FROM public.inventory_stock_source_balances WHERE inventory_item_id = p_item_id;
        v_non_src := round(v_cur - v_src_sum, 3);
        IF v_sign < 0 THEN
          IF v_alloc.qty > greatest(0, v_non_src) THEN
            RAISE EXCEPTION 'Only % of this Item is held as opening stock without a receipt, so % cannot be removed from it. Nothing was posted.',
              greatest(0, v_non_src), v_alloc.qty;
          END IF;
        ELSE
          IF NOT EXISTS (
            SELECT 1 FROM public.inventory_stock_transactions
             WHERE item_id = p_item_id AND transaction_type = 'opening_stock'
          ) THEN
            RAISE EXCEPTION 'This Item has no opening stock record, so stock cannot be added without a receipt source. Nothing was posted.';
          END IF;
        END IF;
      ELSE
        RAISE EXCEPTION 'Unknown allocation kind. Nothing was posted.';
      END IF;

      INSERT INTO public.inventory_stock_correction_allocations (
        correction_txn_id, inventory_item_id, stock_source_id, allocation_kind, qty_change, request_key, created_by
      ) VALUES (
        v_txn_id, p_item_id, v_alloc.source_id, v_alloc.kind, v_sign * v_alloc.qty, p_request_key, p_user_id
      );
    END LOOP;
  END IF;

  UPDATE public.inventory_items
     SET current_stock   = v_after,
         available_stock = greatest(0, v_after - v_res),
         updated_at      = now()
   WHERE id = p_item_id;

  v_shortfall := greatest(0, round(v_res - v_after, 3));
  RETURN jsonb_build_object(
    'already_posted', false, 'transaction_id', v_txn_id, 'difference', v_diff,
    'resulting_stock', v_after, 'reservation_shortfall', v_shortfall
  );
END;
$$;

REVOKE ALL ON FUNCTION public.inventory_correct_stock_with_allocations(uuid, numeric, text, date, uuid, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.inventory_correct_stock_with_allocations(uuid, numeric, text, date, uuid, jsonb, text) TO service_role;

-- 5. Guard: a Stores issue cannot exceed a corrected source's effective free quantity --------------------------------------
CREATE OR REPLACE FUNCTION public.inventory_issue_source_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_src record;
  v_free numeric;
BEGIN
  IF NEW.stock_source_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT * INTO v_src FROM public.inventory_stock_source_balances WHERE id = NEW.stock_source_id;
  IF FOUND AND v_src.correction_qty <> 0 THEN
    v_free := v_src.posted_qty + v_src.correction_qty - v_src.reserved_qty;
    IF NEW.quantity > v_free + 0.0005 THEN
      RAISE EXCEPTION 'Source % has only % free after a stock correction; % cannot be issued from it.',
        coalesce(v_src.grn_number, 'receipt'), greatest(0, round(v_free, 3)), NEW.quantity;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_inventory_issue_source_guard ON public.inventory_material_issues;
CREATE TRIGGER trg_inventory_issue_source_guard
  BEFORE INSERT ON public.inventory_material_issues
  FOR EACH ROW EXECUTE FUNCTION public.inventory_issue_source_guard();
