-- 158: Inventory receipt sources + Stores-confirmed Work Order handover / unused-material return.
-- Run manually in the Supabase SQL editor. Safe to re-run. Run AFTER 140 and 154.
--
-- What this adds (all additive):
--   1. inventory_stock_sources      one immutable row per Receive into Stock posting (GRN line, receipt date,
--                                   supplier, heat number where known, quantity, who/when). Existing GRN receipts
--                                   are backfilled from stores_transactions.
--   2. inventory_material_issues    Stores-confirmed handover of stock from ONE receipt source to ONE Work Order.
--   3. inventory_material_returns   unused-material return (Submitted = still reserved, Accepted = released).
--   4. wo_material_issue_confirm / wo_material_return_submit / wo_material_return_accept
--                                   the only posting paths. Each is idempotent (request key / status check),
--                                   locks the rows it changes, and updates inventory_items.reserved_stock
--                                   (and the stored available_stock) in the same transaction.
--   5. inventory_stock_source_balances (view)   per-receipt Current / Reserved / Available, calculated from the
--                                   records above - nothing is stored or editable.
--   6. grn_receive_into_stock re-created IDENTICAL to script 140, plus one extra INSERT that records the
--      receipt source in the same transaction. Quantity rules, locking and duplicate protection are unchanged.
--
-- Not changed: Current Stock rules, Available = Current - Reserved display, opening stock, stock correction,
-- GRN QC, Work Order tables/status flow, BOM and orders routes.
-- Hold / Resume / Cancel of a Work Order never call these functions, so an actual issue is never erased by a status change.
-- Raw Material Testing does not exist in this codebase yet, so testing_entry_id stays NULL and the balances view reports
-- the missing link for QC-required receipts instead of inventing one.

-- 1. Receipt sources ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inventory_stock_sources (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inventory_item_id     uuid NOT NULL,
  item_code             text,
  stores_transaction_id uuid NOT NULL UNIQUE,
  grn_id                uuid NOT NULL,
  grn_number            text,
  grn_line_item_id      uuid NOT NULL,
  receipt_date          date,
  supplier_code         text,
  supplier_name         text,
  testing_entry_id      uuid,
  heat_no               text,
  heat_source           text,
  posted_qty            numeric(18,3) NOT NULL CHECK (posted_qty > 0),
  uom                   text,
  store_location        text,
  posted_by             uuid,
  posted_by_name        text,
  posted_at             timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_sources_item ON public.inventory_stock_sources (inventory_item_id);
CREATE INDEX IF NOT EXISTS idx_stock_sources_grn  ON public.inventory_stock_sources (grn_id);
CREATE INDEX IF NOT EXISTS idx_stock_sources_line ON public.inventory_stock_sources (grn_line_item_id);

-- Backfill: every receipt already posted through Receive into Stock.
INSERT INTO public.inventory_stock_sources (
  inventory_item_id, item_code, stores_transaction_id, grn_id, grn_number, grn_line_item_id,
  receipt_date, supplier_code, supplier_name, testing_entry_id, heat_no, heat_source,
  posted_qty, uom, store_location, posted_by, posted_by_name, posted_at
)
SELECT st.inventory_item_id, st.item_code, st.id, g.id, g.grn_number, li.id,
       g.grn_date, g.supplier_code, g.supplier_name, NULL,
       nullif(btrim(li.heat_no), ''),
       CASE WHEN nullif(btrim(li.heat_no), '') IS NOT NULL THEN 'GRN line' END,
       st.qty_change, coalesce(st.uom, li.uom), st.store_location, st.created_by, NULL, st.created_at
  FROM public.stores_transactions st
  JOIN public.grn_line_items li ON li.id = st.grn_line_item_id
  JOIN public.grn g             ON g.id  = li.grn_id
 WHERE st.transaction_type = 'GRN_RECEIPT'
   AND st.qty_change > 0
   AND st.inventory_item_id IS NOT NULL
ON CONFLICT (stores_transaction_id) DO NOTHING;

-- 2. Issues and returns -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inventory_material_issues (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_key        text NOT NULL UNIQUE,
  inventory_item_id  uuid NOT NULL,
  stock_source_id    uuid NOT NULL,
  work_order_id      uuid NOT NULL,
  wo_number          text,
  quantity           numeric(18,3) NOT NULL CHECK (quantity > 0),
  uom                text,
  heat_no            text,
  confirmed_by       uuid,
  confirmed_by_name  text,
  confirmed_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_material_issues_item   ON public.inventory_material_issues (inventory_item_id);
CREATE INDEX IF NOT EXISTS idx_material_issues_source ON public.inventory_material_issues (stock_source_id);
CREATE INDEX IF NOT EXISTS idx_material_issues_wo     ON public.inventory_material_issues (work_order_id);

CREATE TABLE IF NOT EXISTS public.inventory_material_returns (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_key        text NOT NULL UNIQUE,
  issue_id           uuid NOT NULL,
  inventory_item_id  uuid NOT NULL,
  stock_source_id    uuid NOT NULL,
  work_order_id      uuid NOT NULL,
  quantity           numeric(18,3) NOT NULL CHECK (quantity > 0),
  status             text NOT NULL DEFAULT 'Submitted' CHECK (status IN ('Submitted', 'Accepted')),
  submitted_by       uuid,
  submitted_by_name  text,
  submitted_at       timestamptz NOT NULL DEFAULT now(),
  accepted_by        uuid,
  accepted_by_name   text,
  accepted_at        timestamptz
);

CREATE INDEX IF NOT EXISTS idx_material_returns_issue  ON public.inventory_material_returns (issue_id);
CREATE INDEX IF NOT EXISTS idx_material_returns_source ON public.inventory_material_returns (stock_source_id);

ALTER TABLE public.inventory_stock_sources    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_material_issues  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_material_returns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "auth_read_stock_sources"    ON public.inventory_stock_sources;
DROP POLICY IF EXISTS "auth_read_material_issues"  ON public.inventory_material_issues;
DROP POLICY IF EXISTS "auth_read_material_returns" ON public.inventory_material_returns;
CREATE POLICY "auth_read_stock_sources"    ON public.inventory_stock_sources    FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_read_material_issues"  ON public.inventory_material_issues  FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_read_material_returns" ON public.inventory_material_returns FOR SELECT TO authenticated USING (true);

-- 3. Calculated balances ------------------------------------------------------
-- Reserved from a source = everything handed to Production minus returns Stores has ACCEPTED.
-- A Submitted (pending) return stays reserved until accepted.
CREATE OR REPLACE FUNCTION public.inventory_source_reserved_qty(p_source_id uuid)
RETURNS numeric
LANGUAGE sql STABLE
AS $$
  SELECT coalesce((SELECT sum(i.quantity) FROM public.inventory_material_issues i
                    WHERE i.stock_source_id = p_source_id), 0)
       - coalesce((SELECT sum(r.quantity) FROM public.inventory_material_returns r
                    WHERE r.stock_source_id = p_source_id AND r.status = 'Accepted'), 0);
$$;

CREATE OR REPLACE VIEW public.inventory_stock_source_balances AS
SELECT s.*,
       s.posted_qty                                                        AS current_qty,
       public.inventory_source_reserved_qty(s.id)                          AS reserved_qty,
       s.posted_qty - public.inventory_source_reserved_qty(s.id)           AS available_qty,
       CASE
         WHEN li.qc_required IS TRUE AND s.testing_entry_id IS NULL
           THEN 'Raw Material Testing link unavailable'
       END                                                                 AS link_gap
  FROM public.inventory_stock_sources s
  LEFT JOIN public.grn_line_items li ON li.id = s.grn_line_item_id;

-- 4a. Stores confirms a handover to a Work Order ------------------------------
-- Current Stock does not change. Reserved increases and Available decreases by the quantity.
CREATE OR REPLACE FUNCTION public.wo_material_issue_confirm(
  p_stock_source_id uuid,
  p_work_order_id   uuid,
  p_qty             numeric,
  p_request_key     text,
  p_user_id         uuid,
  p_user_name       text
) RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_existing   public.inventory_material_issues%ROWTYPE;
  v_src        public.inventory_stock_sources%ROWTYPE;
  v_wo_status  text;
  v_wo_number  text;
  v_cur        numeric;
  v_res        numeric;
  v_src_avail  numeric;
  v_qty        numeric;
  v_issue_id   uuid;
BEGIN
  IF btrim(coalesce(p_request_key, '')) = '' THEN
    RAISE EXCEPTION 'A request key is required to confirm a handover.';
  END IF;
  IF p_qty IS NULL OR p_qty <= 0 THEN
    RAISE EXCEPTION 'Handover quantity must be greater than zero.';
  END IF;
  v_qty := round(p_qty, 3);

  SELECT * INTO v_existing FROM public.inventory_material_issues WHERE request_key = p_request_key;
  IF FOUND THEN
    RETURN jsonb_build_object('already_posted', true, 'issue_id', v_existing.id, 'quantity', v_existing.quantity);
  END IF;

  SELECT * INTO v_src FROM public.inventory_stock_sources WHERE id = p_stock_source_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The receipt source was not found.';
  END IF;

  -- Re-check after the lock so two simultaneous clicks cannot both post.
  SELECT * INTO v_existing FROM public.inventory_material_issues WHERE request_key = p_request_key;
  IF FOUND THEN
    RETURN jsonb_build_object('already_posted', true, 'issue_id', v_existing.id, 'quantity', v_existing.quantity);
  END IF;

  SELECT status, wo_number INTO v_wo_status, v_wo_number FROM public.work_orders WHERE id = p_work_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The Work Order was not found.';
  END IF;
  IF lower(coalesce(v_wo_status, 'draft')) IN ('draft', 'cancelled', 'canceled') THEN
    RAISE EXCEPTION 'Stock cannot be handed over to a % Work Order.', coalesce(v_wo_status, 'Draft');
  END IF;

  SELECT coalesce(current_stock, 0), coalesce(reserved_stock, 0)
    INTO v_cur, v_res
    FROM public.inventory_items
   WHERE id = v_src.inventory_item_id
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The inventory item for this receipt was not found.';
  END IF;

  v_src_avail := v_src.posted_qty - public.inventory_source_reserved_qty(v_src.id);
  IF v_qty > round(v_src_avail, 3) THEN
    RAISE EXCEPTION 'Only % is available from this receipt; % was requested.', round(v_src_avail, 3), v_qty;
  END IF;
  IF v_qty > round(v_cur - v_res, 3) THEN
    RAISE EXCEPTION 'Only % is available for this item; % was requested.', round(v_cur - v_res, 3), v_qty;
  END IF;

  INSERT INTO public.inventory_material_issues (
    request_key, inventory_item_id, stock_source_id, work_order_id, wo_number,
    quantity, uom, heat_no, confirmed_by, confirmed_by_name
  ) VALUES (
    p_request_key, v_src.inventory_item_id, v_src.id, p_work_order_id, v_wo_number,
    v_qty, v_src.uom, v_src.heat_no, p_user_id, p_user_name
  ) RETURNING id INTO v_issue_id;

  UPDATE public.inventory_items
     SET reserved_stock  = v_res + v_qty,
         available_stock = greatest(0, v_cur - (v_res + v_qty))
   WHERE id = v_src.inventory_item_id;

  RETURN jsonb_build_object(
    'already_posted', false, 'issue_id', v_issue_id, 'quantity', v_qty,
    'current_stock', v_cur, 'reserved_stock', v_res + v_qty, 'available_stock', v_cur - (v_res + v_qty)
  );
END;
$$;

-- 4b. Production submits an unused-material return (no stock effect yet) -------
CREATE OR REPLACE FUNCTION public.wo_material_return_submit(
  p_issue_id    uuid,
  p_qty         numeric,
  p_request_key text,
  p_user_id     uuid,
  p_user_name   text
) RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_existing  public.inventory_material_returns%ROWTYPE;
  v_issue     public.inventory_material_issues%ROWTYPE;
  v_committed numeric;
  v_qty       numeric;
  v_ret_id    uuid;
BEGIN
  IF btrim(coalesce(p_request_key, '')) = '' THEN
    RAISE EXCEPTION 'A request key is required to submit a return.';
  END IF;
  IF p_qty IS NULL OR p_qty <= 0 THEN
    RAISE EXCEPTION 'Return quantity must be greater than zero.';
  END IF;
  v_qty := round(p_qty, 3);

  SELECT * INTO v_existing FROM public.inventory_material_returns WHERE request_key = p_request_key;
  IF FOUND THEN
    RETURN jsonb_build_object('already_posted', true, 'return_id', v_existing.id, 'status', v_existing.status);
  END IF;

  SELECT * INTO v_issue FROM public.inventory_material_issues WHERE id = p_issue_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The material issue was not found.';
  END IF;

  SELECT * INTO v_existing FROM public.inventory_material_returns WHERE request_key = p_request_key;
  IF FOUND THEN
    RETURN jsonb_build_object('already_posted', true, 'return_id', v_existing.id, 'status', v_existing.status);
  END IF;

  SELECT coalesce(sum(quantity), 0) INTO v_committed
    FROM public.inventory_material_returns WHERE issue_id = v_issue.id;

  IF v_qty > round(v_issue.quantity - v_committed, 3) THEN
    RAISE EXCEPTION 'Only % of this issue can still be returned; % was requested.',
      round(v_issue.quantity - v_committed, 3), v_qty;
  END IF;

  INSERT INTO public.inventory_material_returns (
    request_key, issue_id, inventory_item_id, stock_source_id, work_order_id,
    quantity, status, submitted_by, submitted_by_name
  ) VALUES (
    p_request_key, v_issue.id, v_issue.inventory_item_id, v_issue.stock_source_id, v_issue.work_order_id,
    v_qty, 'Submitted', p_user_id, p_user_name
  ) RETURNING id INTO v_ret_id;

  RETURN jsonb_build_object('already_posted', false, 'return_id', v_ret_id, 'status', 'Submitted', 'quantity', v_qty);
END;
$$;

-- 4c. Stores accepts the return: Reserved decreases, Available increases, Current is unchanged
CREATE OR REPLACE FUNCTION public.wo_material_return_accept(
  p_return_id uuid,
  p_user_id   uuid,
  p_user_name text
) RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_ret  public.inventory_material_returns%ROWTYPE;
  v_cur  numeric;
  v_res  numeric;
  v_new  numeric;
BEGIN
  SELECT * INTO v_ret FROM public.inventory_material_returns WHERE id = p_return_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The return was not found.';
  END IF;

  IF v_ret.status = 'Accepted' THEN
    RETURN jsonb_build_object('already_posted', true, 'return_id', v_ret.id, 'status', 'Accepted');
  END IF;

  SELECT coalesce(current_stock, 0), coalesce(reserved_stock, 0)
    INTO v_cur, v_res
    FROM public.inventory_items
   WHERE id = v_ret.inventory_item_id
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The inventory item for this return was not found.';
  END IF;

  v_new := greatest(0, v_res - v_ret.quantity);

  UPDATE public.inventory_material_returns
     SET status = 'Accepted', accepted_by = p_user_id, accepted_by_name = p_user_name, accepted_at = now()
   WHERE id = v_ret.id;

  UPDATE public.inventory_items
     SET reserved_stock  = v_new,
         available_stock = greatest(0, v_cur - v_new)
   WHERE id = v_ret.inventory_item_id;

  RETURN jsonb_build_object(
    'already_posted', false, 'return_id', v_ret.id, 'status', 'Accepted', 'quantity', v_ret.quantity,
    'current_stock', v_cur, 'reserved_stock', v_new, 'available_stock', v_cur - v_new
  );
END;
$$;

-- 5. Receive into Stock: identical to script 140 + records the receipt source -----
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
  v_txn_id  uuid;
  v_heat    text;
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
    v_ready := public.grn_line_stores_ready_qty(v_line.id);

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
      store_location, remarks, transaction_date, created_by,
      grn_line_item_id
    ) VALUES (
      'GRN_RECEIPT', v_inv_id, v_line.item_code, coalesce(v_line.item_name, v_inv_nm), v_line.uom,
      v_ready, v_before, v_after,
      'GRN', v_grn.id, coalesce(nullif(v_grn.grn_number, ''), v_grn.source_reference_no),
      v_dest,
      'Received into stock from GRN ' || coalesce(v_grn.grn_number, '') ||
        CASE WHEN v_grn.source_reference_no IS NOT NULL THEN ' (PO ' || v_grn.source_reference_no || ')' ELSE '' END ||
        CASE WHEN p_user_name IS NOT NULL THEN ' by ' || p_user_name ELSE '' END,
      CURRENT_DATE, p_user_id,
      v_line.id
    ) RETURNING id INTO v_txn_id;

    v_heat := nullif(btrim(v_line.heat_no), '');

    INSERT INTO public.inventory_stock_sources (
      inventory_item_id, item_code, stores_transaction_id, grn_id, grn_number, grn_line_item_id,
      receipt_date, supplier_code, supplier_name, testing_entry_id, heat_no, heat_source,
      posted_qty, uom, store_location, posted_by, posted_by_name
    ) VALUES (
      v_inv_id, v_line.item_code, v_txn_id, v_grn.id, v_grn.grn_number, v_line.id,
      v_grn.grn_date, v_grn.supplier_code, v_grn.supplier_name, NULL, v_heat,
      CASE WHEN v_heat IS NOT NULL THEN 'GRN line' END,
      v_ready, v_line.uom, v_dest, p_user_id, p_user_name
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
