-- ============================================================
-- 138_grn_save_qc_allow_partial.sql
--
-- QC list: a QC-required Item may now be inspected in stages.
-- Accepted Qty + Rejected Qty may be LESS than the Received Qty; the
-- remaining quantity is "awaiting inspection" and the GRN stays Pending QC
-- until every QC-required Item is fully classified.
--
-- Only grn_save_qc() changes. Everything else is identical to script 121:
--   * Accepted + Rejected may not exceed Received.
--   * A line stays inspection_status = 'Pending' while quantity is still
--     uninspected, so grn_line_ready_qty() returns 0 for it and nothing can
--     be received into stock from a partly inspected Item (inventory
--     behaviour is unchanged).
--   * Once Accepted + Rejected = Received the line is classified exactly as before
--     (Accepted / Rejected / Partially Accepted).
--   * An Item that already has stock received must stay fully classified and
--     Accepted Qty can never drop below the quantity already in stock.
--
-- No table, column or data is changed. Safe to run more than once.
-- ============================================================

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
    IF round(v_acc + v_rej, 3) > round(coalesce(v_line.received_qty, 0), 3) THEN
      RAISE EXCEPTION '%: Accepted Qty + Rejected Qty cannot be more than the Received Qty (%).',
        v_line.item_code, coalesce(v_line.received_qty, 0)::double precision;
    END IF;
    IF v_acc < coalesce(v_line.stock_received_qty, 0) THEN
      RAISE EXCEPTION '%: % has already been added to inventory, so Accepted Qty cannot be lower than that.',
        v_line.item_code, v_line.stock_received_qty::double precision;
    END IF;
    IF round(v_acc + v_rej, 3) < round(coalesce(v_line.received_qty, 0), 3)
       AND coalesce(v_line.stock_received_qty, 0) > 0 THEN
      RAISE EXCEPTION '%: stock has already been received for this item, so it must stay fully inspected (Accepted Qty + Rejected Qty = Received Qty).',
        v_line.item_code;
    END IF;

    v_status := CASE
      WHEN round(v_acc + v_rej, 3) < round(coalesce(v_line.received_qty, 0), 3) THEN 'Pending'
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
