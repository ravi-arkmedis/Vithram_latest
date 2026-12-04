-- 159: Multiple heat numbers (rods) within ONE GRN material line.
-- Run manually in the Supabase SQL editor. Safe to re-run. Run AFTER 158.
--
-- What this adds (all additive):
--   1. grn_line_heat_sources     one row per rod / heat under a GRN material line: Heat Number, original Material Qty,
--                                UOM, Quality status and the linked Raw Material Testing row. Raw Material Testing does
--                                not exist in this codebase yet, so THIS TABLE IS THE CONNECTION POINT it will write to.
--                                Inventory never creates or edits these rows - it only reads them.
--   2. inventory_stock_sources.heat_source_id   links each receipt source to the exact heat row (unique, so one heat can
--                                never be posted twice).
--   3. grn_receive_into_stock    re-created IDENTICAL to script 158 for every GRN line that has NO heat rows.
--                                For a line that HAS heat rows it posts each Quality-approved heat separately:
--                                  - one stores_transactions row and one inventory_stock_sources row per heat
--                                  - quantity = that heat's own recorded Material Qty (never an equal split, never the
--                                    full Received Qty against every heat)
--                                  - Pending / Rejected heats contribute nothing
--                                  - a heat already posted is never posted again (row lock + unique link)
--                                  - total posted never exceeds the quantity the line is ready for (same figure the GRN
--                                    screen shows), and a heat is posted whole or not at all
--                                  - a UOM mismatch between heat and line stops the receipt: no kg <-> m conversion.
--   4. inventory_stock_source_balances (view) re-created with the heat link and the original Material Qty shown
--                                separately from the source's remaining balance.
--
-- Not changed: wo_material_issue_confirm / return functions (they already work per source, so a handover or accepted return
-- affects only its own heat; a full planned issue must still be covered by ONE source), Current Stock rules,
-- Available = Current - Reserved, opening stock, stock correction, ordinary component GRN lines, GRN QC, grn_line_ready_qty,
-- grn_line_stores_ready_qty, Work Order tables.
-- Existing sources keep their data; no heat numbers are invented for them.

-- 1. Per-rod heat sources ------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.grn_line_heat_sources (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grn_line_item_id   uuid NOT NULL,
  heat_no            text NOT NULL CHECK (btrim(heat_no) <> ''),
  material_qty       numeric(18,3) NOT NULL CHECK (material_qty > 0),
  uom                text,
  testing_entry_id   uuid,
  qc_status          text NOT NULL DEFAULT 'Pending' CHECK (qc_status IN ('Pending', 'Approved', 'Rejected')),
  stock_received_qty numeric(18,3) NOT NULL DEFAULT 0 CHECK (stock_received_qty >= 0),
  created_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT grn_line_heat_sources_received_within_qty CHECK (stock_received_qty <= material_qty)
);

CREATE INDEX IF NOT EXISTS idx_grn_line_heat_sources_line ON public.grn_line_heat_sources (grn_line_item_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_grn_line_heat_sources_testing
  ON public.grn_line_heat_sources (testing_entry_id) WHERE testing_entry_id IS NOT NULL;

ALTER TABLE public.grn_line_heat_sources ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_grn_line_heat_sources" ON public.grn_line_heat_sources;
CREATE POLICY "auth_read_grn_line_heat_sources" ON public.grn_line_heat_sources FOR SELECT TO authenticated USING (true);

-- 2. Receipt source -> heat link ------------------------------------------------
ALTER TABLE public.inventory_stock_sources ADD COLUMN IF NOT EXISTS heat_source_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS uq_stock_sources_heat_source
  ON public.inventory_stock_sources (heat_source_id) WHERE heat_source_id IS NOT NULL;

-- 3. Balances view (dropped and re-created because the source table gained a column) --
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
       END                                                                 AS link_gap
  FROM public.inventory_stock_sources s
  LEFT JOIN public.grn_line_items li        ON li.id = s.grn_line_item_id
  LEFT JOIN public.grn_line_heat_sources hs ON hs.id = s.heat_source_id;

-- 4. Receive into Stock: identical to script 158 for ordinary lines, heat-wise for lines with heat rows --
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
  v_hs          public.grn_line_heat_sources%ROWTYPE;
  v_dest        text;
  v_ready       numeric;
  v_exp         numeric;
  v_inv_id      uuid;
  v_inv_nm      text;
  v_before      numeric;
  v_after       numeric;
  v_txn_id      uuid;
  v_heat        text;
  v_has_heat    boolean;
  v_budget      numeric;
  v_remaining   numeric;
  v_line_posted numeric;
  v_heats       jsonb;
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

    v_has_heat := EXISTS (SELECT 1 FROM public.grn_line_heat_sources hs WHERE hs.grn_line_item_id = v_line.id);

    IF NOT v_has_heat THEN
      -- Ordinary line (no heat rows): exactly as script 158.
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
    ELSE
      -- Line with heat rows: post each Quality-approved, not-yet-posted heat on its own.
      v_budget      := v_ready;
      v_line_posted := 0;
      v_heats       := '[]'::jsonb;

      FOR v_hs IN
        SELECT * FROM public.grn_line_heat_sources
         WHERE grn_line_item_id = v_line.id
           AND qc_status = 'Approved'
           AND material_qty - stock_received_qty > 0
         ORDER BY created_at, id
           FOR UPDATE
      LOOP
        v_remaining := round(v_hs.material_qty - v_hs.stock_received_qty, 3);

        -- A heat is posted whole or not at all, and never beyond what the line is ready for.
        IF v_remaining > v_budget THEN
          CONTINUE;
        END IF;

        IF v_hs.uom IS NOT NULL AND lower(btrim(v_hs.uom)) <> lower(btrim(coalesce(v_line.uom, ''))) THEN
          RAISE EXCEPTION 'Heat % is recorded in % but the GRN line is in %. No unit conversion is applied - nothing was added.',
            v_hs.heat_no, v_hs.uom, coalesce(v_line.uom, 'no unit');
        END IF;

        v_after := v_before + v_remaining;

        UPDATE public.inventory_items SET current_stock = v_after WHERE id = v_inv_id;

        INSERT INTO public.stores_transactions (
          transaction_type, inventory_item_id, item_code, item_name, uom,
          qty_change, stock_before, stock_after,
          source_type, source_id, source_reference_no,
          store_location, remarks, transaction_date, created_by,
          grn_line_item_id
        ) VALUES (
          'GRN_RECEIPT', v_inv_id, v_line.item_code, coalesce(v_line.item_name, v_inv_nm), v_line.uom,
          v_remaining, v_before, v_after,
          'GRN', v_grn.id, coalesce(nullif(v_grn.grn_number, ''), v_grn.source_reference_no),
          v_dest,
          'Received into stock from GRN ' || coalesce(v_grn.grn_number, '') ||
            ', Heat ' || v_hs.heat_no ||
            CASE WHEN v_grn.source_reference_no IS NOT NULL THEN ' (PO ' || v_grn.source_reference_no || ')' ELSE '' END ||
            CASE WHEN p_user_name IS NOT NULL THEN ' by ' || p_user_name ELSE '' END,
          CURRENT_DATE, p_user_id,
          v_line.id
        ) RETURNING id INTO v_txn_id;

        INSERT INTO public.inventory_stock_sources (
          inventory_item_id, item_code, stores_transaction_id, grn_id, grn_number, grn_line_item_id,
          receipt_date, supplier_code, supplier_name, testing_entry_id, heat_no, heat_source,
          posted_qty, uom, store_location, posted_by, posted_by_name, heat_source_id
        ) VALUES (
          v_inv_id, v_line.item_code, v_txn_id, v_grn.id, v_grn.grn_number, v_line.id,
          v_grn.grn_date, v_grn.supplier_code, v_grn.supplier_name, v_hs.testing_entry_id, v_hs.heat_no,
          CASE WHEN v_hs.testing_entry_id IS NOT NULL THEN 'Raw Material Testing' ELSE 'GRN heat source' END,
          v_remaining, coalesce(v_hs.uom, v_line.uom), v_dest, p_user_id, p_user_name, v_hs.id
        );

        UPDATE public.grn_line_heat_sources
           SET stock_received_qty = stock_received_qty + v_remaining
         WHERE id = v_hs.id;

        v_before      := v_after;
        v_budget      := v_budget - v_remaining;
        v_line_posted := v_line_posted + v_remaining;
        v_heats := v_heats || jsonb_build_object('heat_source_id', v_hs.id, 'heat_no', v_hs.heat_no, 'qty', v_remaining);
      END LOOP;

      IF v_line_posted > 0 THEN
        UPDATE public.grn_line_items
           SET stock_received_qty = coalesce(stock_received_qty, 0) + v_line_posted
         WHERE id = v_line.id;

        v_any := true;
        v_added := v_added || jsonb_build_object(
          'line_id', v_line.id, 'item_code', v_line.item_code, 'qty', v_line_posted,
          'stock_before', v_after - v_line_posted, 'stock_after', v_after, 'destination', v_dest,
          'heats', v_heats
        );
      END IF;
    END IF;
  END LOOP;

  IF NOT v_any THEN
    RAISE EXCEPTION 'Nothing is ready to add to inventory on this GRN.';
  END IF;

  UPDATE public.grn SET updated_by = p_user_id WHERE id = p_grn_id;

  RETURN v_added;
END;
$$;

-- Controlled developer test setup (illustrative, NOT run by this script) ---------------------------------
-- Replace <LINE_ID> with a QC-required GRN line of 40 kg whose Accepted Qty has been set by Quality to the
-- approved total (the receipt is limited to that figure). Then:
--
--   INSERT INTO public.grn_line_heat_sources (grn_line_item_id, heat_no, material_qty, uom, qc_status) VALUES
--     ('<LINE_ID>', 'A',  8, 'kg', 'Approved'),
--     ('<LINE_ID>', 'B',  9, 'kg', 'Approved'),
--     ('<LINE_ID>', 'C', 11, 'kg', 'Pending'),
--     ('<LINE_ID>', 'D', 12, 'kg', 'Rejected');
--   -- set the line's accepted_qty to 17, then Receive into Stock  -> A and B post (17 kg), C and D add nothing.
--   -- approve C (qc_status = 'Approved'), set accepted_qty to 28, Receive again -> C posts 11 kg; a retry adds nothing.
