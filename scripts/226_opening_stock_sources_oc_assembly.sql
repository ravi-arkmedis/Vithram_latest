-- 226 — Genuine Opening Stock sources for OC reservation / Assembly issue.
-- Must run AFTER 200, 208, 214, 216 and 225 in a backed-up TEST database.
-- Uses ONLY recorded opening_stock transactions; never invents a GRN, supplier or receipt.
-- The Inventory Item remains the single authoritative Current/Reserved/Available balance.
BEGIN;

-- A stock source may originate in a real Stores receipt OR an actual Opening Stock transaction.
-- Previous versions required receipt columns even for sources without a receipt.
ALTER TABLE public.inventory_stock_sources
  ALTER COLUMN stores_transaction_id DROP NOT NULL,
  ALTER COLUMN grn_id DROP NOT NULL,
  ALTER COLUMN grn_line_item_id DROP NOT NULL;
ALTER TABLE public.inventory_stock_sources
  ADD COLUMN IF NOT EXISTS opening_stock_txn_id uuid;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_inventory_opening_source_transaction') THEN
   ALTER TABLE public.inventory_stock_sources
     ADD CONSTRAINT fk_inventory_opening_source_transaction
     FOREIGN KEY(opening_stock_txn_id) REFERENCES public.inventory_stock_transactions(id) ON DELETE RESTRICT;
 END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS ux_inventory_source_opening_txn
  ON public.inventory_stock_sources(opening_stock_txn_id)
  WHERE opening_stock_txn_id IS NOT NULL;

-- Enforce the source's genuine identity, with null GRN fields for Opening Stock.
ALTER TABLE public.inventory_stock_sources DROP CONSTRAINT IF EXISTS inventory_stock_source_origin_check;
ALTER TABLE public.inventory_stock_sources ADD CONSTRAINT inventory_stock_source_origin_check CHECK (
  (opening_stock_txn_id IS NOT NULL
    AND stores_transaction_id IS NULL AND grn_id IS NULL AND grn_line_item_id IS NULL)
  OR
  (opening_stock_txn_id IS NULL
    AND stores_transaction_id IS NOT NULL AND grn_id IS NOT NULL AND grn_line_item_id IS NOT NULL)
);

-- Opening source is derived exclusively from the actual opening transaction row.
-- Never make a source for a zero/negative transaction or a non-opening correction.
CREATE OR REPLACE FUNCTION public.register_inventory_opening_stock_source()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_item record;
BEGIN
  IF NEW.transaction_type <> 'opening_stock' THEN RETURN NEW; END IF;
  IF NEW.quantity_change IS NULL OR NEW.quantity_change<=0 THEN
    RAISE EXCEPTION 'An Opening Stock source requires a positive, recorded Opening Stock transaction.';
  END IF;
  SELECT i.item_code,u.abbreviation AS uom INTO v_item
    FROM public.inventory_items i LEFT JOIN public.inventory_uoms u ON u.id=i.uom_id
   WHERE i.id=NEW.item_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Opening Stock source has no Inventory Item.'; END IF;
  INSERT INTO public.inventory_stock_sources (
    inventory_item_id,item_code,opening_stock_txn_id,posted_qty,uom,
    receipt_date,posted_by,posted_at
  ) VALUES (
    NEW.item_id,v_item.item_code,NEW.id,NEW.quantity_change,v_item.uom,
    NEW.transaction_date,NEW.created_by,NEW.created_at
  ) ON CONFLICT (opening_stock_txn_id) WHERE opening_stock_txn_id IS NOT NULL DO NOTHING;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_register_opening_stock_source ON public.inventory_stock_transactions;
CREATE TRIGGER trg_register_opening_stock_source
AFTER INSERT ON public.inventory_stock_transactions
FOR EACH ROW EXECUTE FUNCTION public.register_inventory_opening_stock_source();

-- Backfill only authentic historical opening transactions; never synthesize identifiers.
INSERT INTO public.inventory_stock_sources (
  inventory_item_id,item_code,opening_stock_txn_id,posted_qty,uom,
  receipt_date,posted_by,posted_at
)
SELECT t.item_id,i.item_code,t.id,t.quantity_change,u.abbreviation,
       t.transaction_date,t.created_by,t.created_at
FROM public.inventory_stock_transactions t
JOIN public.inventory_items i ON i.id=t.item_id
LEFT JOIN public.inventory_uoms u ON u.id=i.uom_id
WHERE t.transaction_type='opening_stock' AND t.quantity_change>0
ON CONFLICT (opening_stock_txn_id) WHERE opening_stock_txn_id IS NOT NULL DO NOTHING;

-- Original corrective adjustments with allocation_kind='opening' were deliberately
-- source-less. Attribute them to the ONE genuine opening source for the same Item.
-- Receipt corrections remain attributed to their exact receipt source, unchanged.
CREATE OR REPLACE FUNCTION public.inventory_source_allocated_qty(p_source_id uuid)
RETURNS numeric LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT coalesce(sum(a.qty_change),0)
 FROM public.inventory_stock_correction_allocations a
 JOIN public.inventory_stock_sources s ON s.id=p_source_id
 WHERE a.stock_source_id=s.id
   OR (s.opening_stock_txn_id IS NOT NULL
       AND a.allocation_kind='opening' AND a.stock_source_id IS NULL
       AND a.inventory_item_id=s.inventory_item_id
       AND (SELECT count(*) FROM public.inventory_stock_sources x
            WHERE x.inventory_item_id=s.inventory_item_id
              AND x.opening_stock_txn_id IS NOT NULL)=1);
$$;

-- Patch the existing source-aware Correct Stock transaction so genuine Opening Stock
-- remains correctable after it becomes a named stock source. The original function's
-- "Current minus all named sources" assumption no longer applies to these records.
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
        SELECT coalesce(sum(b.eff_current_qty),0) INTO v_non_src
          FROM public.inventory_stock_source_balances b
          JOIN public.inventory_stock_sources s ON s.id=b.id
         WHERE b.inventory_item_id=p_item_id AND s.opening_stock_txn_id IS NOT NULL;
        IF NOT EXISTS (SELECT 1 FROM public.inventory_stock_sources s
                       WHERE s.inventory_item_id=p_item_id AND s.opening_stock_txn_id IS NOT NULL) THEN
          RAISE EXCEPTION 'The Item has no genuine Opening Stock transaction source. Nothing was posted.';
        END IF;
        IF v_sign < 0 THEN
          IF v_alloc.qty > greatest(0, v_non_src -
                 coalesce((SELECT sum(greatest(0,r.reserved_qty-r.issued_qty))
                           FROM public.oc_component_source_reservations r
                           JOIN public.inventory_stock_sources s ON s.id=r.stock_source_id
                           WHERE r.inventory_item_id=p_item_id AND s.opening_stock_txn_id IS NOT NULL),0)) THEN
            RAISE EXCEPTION 'Only % unissued, unreserved Opening Stock is available for correction. Nothing was posted.',
              greatest(0,v_non_src),v_alloc.qty;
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

-- A real Opening Stock source must not be misrepresented as a GRN/heat source.
-- Zero balance and unresolvable multi-origin entries remain visible as diagnostic gaps.
CREATE OR REPLACE VIEW public.inventory_opening_source_reconciliation AS
SELECT i.id AS inventory_item_id,i.item_code,i.current_stock,i.reserved_stock,
       (i.current_stock-i.reserved_stock) AS available_stock,
       coalesce(sum(CASE WHEN s.opening_stock_txn_id IS NOT NULL THEN b.eff_current_qty ELSE 0 END),0) AS opening_effective_current,
       coalesce(sum(b.eff_current_qty),0) AS all_sources_effective_current,
       coalesce(sum(CASE WHEN s.opening_stock_txn_id IS NOT NULL THEN b.eff_available_qty ELSE 0 END),0) AS opening_effective_available,
       count(s.opening_stock_txn_id) AS genuine_opening_sources,
       i.current_stock-coalesce(sum(b.eff_current_qty),0) AS unattributed_current_difference
FROM public.inventory_items i
LEFT JOIN public.inventory_stock_sources s ON s.inventory_item_id=i.id
LEFT JOIN public.inventory_stock_source_balances b ON b.id=s.id
GROUP BY i.id,i.item_code,i.current_stock,i.reserved_stock;

-- Stored source identities must not be changed after reservations or issues.
CREATE OR REPLACE FUNCTION public.guard_inventory_opening_source_identity()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD.opening_stock_txn_id IS NOT NULL AND
    (NEW.opening_stock_txn_id IS DISTINCT FROM OLD.opening_stock_txn_id OR
     NEW.inventory_item_id IS DISTINCT FROM OLD.inventory_item_id OR
     NEW.posted_qty IS DISTINCT FROM OLD.posted_qty) THEN
   RAISE EXCEPTION 'Opening Stock source identity/quantity is immutable; use an audited stock correction.';
 END IF;
 IF TG_OP='DELETE' AND OLD.opening_stock_txn_id IS NOT NULL THEN
   RAISE EXCEPTION 'Opening Stock source cannot be deleted; history is retained.';
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
DROP TRIGGER IF EXISTS trg_guard_inventory_opening_source ON public.inventory_stock_sources;
CREATE TRIGGER trg_guard_inventory_opening_source BEFORE UPDATE OR DELETE
ON public.inventory_stock_sources FOR EACH ROW EXECUTE FUNCTION public.guard_inventory_opening_source_identity();

COMMIT;
-- TEST-ONLY read checks (do not change stock):
-- SELECT * FROM public.inventory_opening_source_reconciliation WHERE abs(unattributed_current_difference)>0.0005;
-- SELECT opening_stock_txn_id,grn_id,grn_line_item_id,posted_qty FROM public.inventory_stock_sources WHERE opening_stock_txn_id IS NOT NULL;
