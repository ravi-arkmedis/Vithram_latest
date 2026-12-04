-- 165: Stores -> Raw Material Receiving -> Receive into Stock for ONE Approved for Use heat.
-- Run manually in the Supabase SQL editor. Safe to re-run. Run AFTER 158, 159, 163 and 164.
--
-- What this adds / changes:
--   1. inventory_stock_sources.stock_receipt_date      the date the cleared material was actually received into usable stock
--                                                       (separate from the original GRN Receipt Date, which is untouched).
--                                                       Recorded At / Recorded By stay in posted_at / posted_by_name (actual).
--   2. stores_receive_heat_into_stock()                 ONE locked transaction that, for ONE heat:
--                                                         - rechecks the saved heat source, the current effective Quality decision
--                                                           (Approved), the GRN line / GRN, UOM, quantity, date and earlier receipt
--                                                         - posts that heat's own saved Material Qty (never the whole GRN quantity,
--                                                           never an equal split, no unit conversion, no sample deduction)
--                                                         - increases the Item's Current Stock, writes one stores_transactions row
--                                                           (GRN_RECEIPT), one inventory_stock_sources row, and marks the heat and
--                                                           the GRN line as received - all together or not at all
--                                                         - Reserved Stock is untouched, so Available (= Current - Reserved) rises
--                                                         - an already received heat is never posted again; the saved result is
--                                                           returned with already_received = true instead
--   3. grn_receive_into_stock()                          re-created IDENTICAL to script 159 for ordinary lines, except that a GRN line
--                                                       that has heat rows is no longer posted from the GRN screen: those heats are
--                                                       received only from Stores -> Raw Material Receiving. This removes the second
--                                                       independent posting route.
--
-- Not changed: Reserved Stock rules, Work Order handover / return functions, opening stock, stock correction,
-- GRN QC, Raw Material Testing correction locks (script 164 already blocks Correct Entry once a heat has a receipt),
-- ordinary purchased-component and Job Order receiving.

-- 1. Stock Receipt Date --------------------------------------------------------
ALTER TABLE public.inventory_stock_sources ADD COLUMN IF NOT EXISTS stock_receipt_date date;

-- 2. Receive ONE approved heat into stock ----------------------------------------
CREATE OR REPLACE FUNCTION public.stores_receive_heat_into_stock(
  p_heat_source_id     uuid,
  p_stock_receipt_date date,
  p_user_id            uuid,
  p_user_name          text,
  p_destination        text DEFAULT 'Stores'
) RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_hs        public.grn_line_heat_sources%ROWTYPE;
  v_line      public.grn_line_items%ROWTYPE;
  v_grn       public.grn%ROWTYPE;
  v_src       public.inventory_stock_sources%ROWTYPE;
  v_dec       public.rmt_heat_decisions%ROWTYPE;
  v_line_id   uuid;
  v_grn_id    uuid;
  v_dest      text;
  v_uom       text;
  v_qty       numeric;
  v_inv_id    uuid;
  v_inv_nm    text;
  v_before    numeric;
  v_after     numeric;
  v_txn_id    uuid;
  v_today     date;
  v_approved  date;
BEGIN
  IF p_heat_source_id IS NULL THEN
    RAISE EXCEPTION 'The heat to receive was not identified. Nothing was added.';
  END IF;

  -- Lock order matches grn_receive_into_stock: GRN first, then the heat.
  SELECT grn_line_item_id INTO v_line_id FROM public.grn_line_heat_sources WHERE id = p_heat_source_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The heat source was not found. Nothing was added.';
  END IF;
  SELECT grn_id INTO v_grn_id FROM public.grn_line_items WHERE id = v_line_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The GRN material line of this heat was not found. Nothing was added.';
  END IF;

  SELECT * INTO v_grn FROM public.grn WHERE id = v_grn_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The GRN of this heat was not found. Nothing was added.';
  END IF;

  SELECT * INTO v_hs FROM public.grn_line_heat_sources WHERE id = p_heat_source_id FOR UPDATE;

  -- Already received: return the saved result, never post again.
  SELECT * INTO v_src FROM public.inventory_stock_sources WHERE heat_source_id = v_hs.id;
  IF FOUND OR coalesce(v_hs.stock_received_qty, 0) > 0 THEN
    RETURN jsonb_build_object(
      'already_received', true,
      'heat_source_id', v_hs.id,
      'heat_no', v_hs.heat_no,
      'qty', coalesce(v_src.posted_qty, v_hs.stock_received_qty),
      'uom', coalesce(v_src.uom, v_hs.uom),
      'stock_receipt_date', v_src.stock_receipt_date,
      'recorded_at', v_src.posted_at,
      'recorded_by', v_src.posted_by_name
    );
  END IF;

  IF v_grn.status IN ('Draft', 'Cancelled') THEN
    RAISE EXCEPTION 'GRN % is % and cannot be received into stock. Nothing was added.', coalesce(v_grn.grn_number, ''), v_grn.status;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.stores_transactions st
     WHERE st.source_type = 'GRN' AND st.source_id::text = v_grn.id::text AND st.transaction_type = 'GRN_ACCEPTED'
  ) THEN
    RAISE EXCEPTION 'This GRN was already accepted into inventory under the earlier process. Nothing was added.';
  END IF;

  -- Current effective Quality approval, rechecked from the saved decision (not from what the screen showed).
  IF v_hs.qc_status <> 'Approved' OR v_hs.testing_entry_id IS NULL THEN
    RAISE EXCEPTION 'Heat % is not currently Approved for Use. Reload the list. Nothing was added.', v_hs.heat_no;
  END IF;
  SELECT * INTO v_dec FROM public.rmt_heat_decisions WHERE entry_id = v_hs.testing_entry_id;
  IF NOT FOUND OR v_dec.decision <> 'Approved' OR v_dec.decided_at IS NULL THEN
    RAISE EXCEPTION 'The Quality approval for heat % is no longer in effect. Reload the list. Nothing was added.', v_hs.heat_no;
  END IF;

  SELECT * INTO v_line FROM public.grn_line_items WHERE id = v_hs.grn_line_item_id FOR UPDATE;

  v_qty := round(coalesce(v_hs.material_qty, 0), 3);
  IF v_qty <= 0 THEN
    RAISE EXCEPTION 'Heat % has no saved Material Qty. Nothing was added.', v_hs.heat_no;
  END IF;

  v_uom := coalesce(nullif(btrim(v_hs.uom), ''), nullif(btrim(v_line.uom), ''));
  IF v_uom IS NULL THEN
    RAISE EXCEPTION 'Heat % has no unit of measure. Nothing was added.', v_hs.heat_no;
  END IF;
  IF nullif(btrim(v_hs.uom), '') IS NOT NULL AND nullif(btrim(v_line.uom), '') IS NOT NULL
     AND lower(btrim(v_hs.uom)) <> lower(btrim(v_line.uom)) THEN
    RAISE EXCEPTION 'Heat % is recorded in % but the GRN line is in %. No unit conversion is applied - nothing was added.',
      v_hs.heat_no, v_hs.uom, v_line.uom;
  END IF;

  -- The approval put this heat's quantity on the line as accepted; it must still be there and not yet received.
  IF round(coalesce(v_line.accepted_qty, 0) - coalesce(v_line.stock_received_qty, 0), 3) < v_qty THEN
    RAISE EXCEPTION 'The accepted quantity on the GRN line no longer covers heat %. Reload the list. Nothing was added.', v_hs.heat_no;
  END IF;

  -- Stock Receipt Date: required, not in the future, not before the effective Quality approval date (IST).
  IF p_stock_receipt_date IS NULL THEN
    RAISE EXCEPTION 'Stock Receipt Date is required. Nothing was added.';
  END IF;
  v_today    := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_approved := (v_dec.decided_at AT TIME ZONE 'Asia/Kolkata')::date;
  IF p_stock_receipt_date > v_today THEN
    RAISE EXCEPTION 'Stock Receipt Date cannot be in the future. Nothing was added.';
  END IF;
  IF p_stock_receipt_date < v_approved THEN
    RAISE EXCEPTION 'Stock Receipt Date cannot be earlier than the Quality approval date (%). Nothing was added.', to_char(v_approved, 'DD Mon YYYY');
  END IF;

  v_dest := coalesce(nullif(btrim(p_destination), ''), 'Stores');

  SELECT id, item_name, coalesce(current_stock, 0)
    INTO v_inv_id, v_inv_nm, v_before
    FROM public.inventory_items
   WHERE lower(btrim(item_code)) = lower(btrim(v_line.item_code))
   ORDER BY id
   LIMIT 1
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Item % was not found in Inventory Items, so it cannot be received into stock. Nothing was added.', v_line.item_code;
  END IF;

  v_after := v_before + v_qty;

  UPDATE public.inventory_items SET current_stock = v_after WHERE id = v_inv_id;

  INSERT INTO public.stores_transactions (
    transaction_type, inventory_item_id, item_code, item_name, uom,
    qty_change, stock_before, stock_after,
    source_type, source_id, source_reference_no,
    store_location, remarks, transaction_date, created_by,
    grn_line_item_id
  ) VALUES (
    'GRN_RECEIPT', v_inv_id, v_line.item_code, coalesce(v_line.item_name, v_inv_nm), v_uom,
    v_qty, v_before, v_after,
    'GRN', v_grn.id, coalesce(nullif(v_grn.grn_number, ''), v_grn.source_reference_no),
    v_dest,
    'Received into stock from GRN ' || coalesce(v_grn.grn_number, '') ||
      ', Heat ' || v_hs.heat_no ||
      ', Stock Receipt Date ' || to_char(p_stock_receipt_date, 'DD Mon YYYY') ||
      CASE WHEN p_user_name IS NOT NULL THEN ' by ' || p_user_name ELSE '' END,
    p_stock_receipt_date, p_user_id,
    v_line.id
  ) RETURNING id INTO v_txn_id;

  INSERT INTO public.inventory_stock_sources (
    inventory_item_id, item_code, stores_transaction_id, grn_id, grn_number, grn_line_item_id,
    receipt_date, supplier_code, supplier_name, testing_entry_id, heat_no, heat_source,
    posted_qty, uom, store_location, posted_by, posted_by_name, heat_source_id, stock_receipt_date
  ) VALUES (
    v_inv_id, v_line.item_code, v_txn_id, v_grn.id, v_grn.grn_number, v_line.id,
    v_grn.grn_date, v_grn.supplier_code, v_grn.supplier_name, v_hs.testing_entry_id, v_hs.heat_no,
    'Raw Material Testing',
    v_qty, v_uom, v_dest, p_user_id, p_user_name, v_hs.id, p_stock_receipt_date
  );

  UPDATE public.grn_line_heat_sources
     SET stock_received_qty = coalesce(stock_received_qty, 0) + v_qty
   WHERE id = v_hs.id;

  UPDATE public.grn_line_items
     SET stock_received_qty = coalesce(stock_received_qty, 0) + v_qty
   WHERE id = v_line.id;

  RETURN jsonb_build_object(
    'already_received', false,
    'heat_source_id', v_hs.id,
    'heat_no', v_hs.heat_no,
    'qty', v_qty,
    'uom', v_uom,
    'stock_before', v_before,
    'stock_after', v_after,
    'stock_receipt_date', p_stock_receipt_date,
    'recorded_by', p_user_name
  );
END;
$$;

REVOKE ALL ON FUNCTION public.stores_receive_heat_into_stock(uuid, date, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.stores_receive_heat_into_stock(uuid, date, uuid, text, text) TO service_role;

-- 3. GRN Receive into Stock: identical to script 159 for ordinary lines; heat lines are skipped --------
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
  v_grn         public.grn%ROWTYPE;
  v_line        public.grn_line_items%ROWTYPE;
  v_dest        text;
  v_ready       numeric;
  v_exp         numeric;
  v_inv_id      uuid;
  v_inv_nm      text;
  v_before      numeric;
  v_after       numeric;
  v_txn_id      uuid;
  v_heat        text;
  v_added       jsonb := '[]'::jsonb;
  v_any         boolean := false;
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
    -- Raw material heats are received one by one from Stores -> Raw Material Receiving, never from here.
    IF EXISTS (SELECT 1 FROM public.grn_line_heat_sources hs WHERE hs.grn_line_item_id = v_line.id) THEN
      CONTINUE;
    END IF;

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
