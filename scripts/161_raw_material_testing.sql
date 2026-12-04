-- 161: Raw Material Testing - rod / Heat Number identification.
-- Run manually in the Supabase SQL editor. Safe to re-run. Run AFTER 159.
--
-- What this adds (all additive, no existing function or table is changed):
--   1. raw_material_testing_entries   one row per rod under a received GRN raw-material line. Heat Number and Material Qty
--                                     may each be blank while Quality is still collecting details (a saved draft). Heat
--                                     Number is unique across ALL rods (case-insensitive, trimmed).
--   2. rmt_save_entries()             one atomic save under a lock on the GRN line:
--                                       - only a received, QC-required Raw Material line of a non-draft GRN
--                                       - UOM is always inherited from the GRN line (never taken from the caller)
--                                       - Material Qty must be > 0 and within 3 decimals; total of all rods on the line
--                                         can never exceed the line's Received Qty
--                                       - Heat Number cannot repeat inside the save, in another rod or in another receipt
--                                       - a rod whose Quality decision is made or that is already received into stock is
--                                         locked: its Heat Number and Material Qty cannot change
--                                       - when BOTH Heat Number and Material Qty are present the rod is mirrored into
--                                         grn_line_heat_sources (the table Receive into Stock already reads, script 159).
--                                         qc_status stays 'Pending' - saving identity never approves or receives stock.
--                                       - an unrecorded part of the Received Qty is simply not represented: it is never
--                                         assigned to a heat and never posted to stock.
--   3. rmt_delete_entry()             removes a rod that is not locked.
--   4. rmt_line_ready_for_sending()   true only when the line has rods and every rod has a Heat Number and Material Qty.
--                                     Sample sending (a later section) must call this before it records a send.
--
-- Not changed: grn_receive_into_stock, GRN QC, Current Stock, Available / Reserved, Work Orders, Stores, Inventory.

-- 1. Rod entries ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.raw_material_testing_entries (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grn_id            uuid,
  grn_line_item_id  uuid NOT NULL,
  heat_no           text CHECK (heat_no IS NULL OR btrim(heat_no) <> ''),
  material_qty      numeric(18,3) CHECK (material_qty IS NULL OR material_qty > 0),
  uom               text,
  created_by        uuid,
  created_by_name   text,
  updated_by        uuid,
  updated_by_name   text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rmt_entries_line ON public.raw_material_testing_entries (grn_line_item_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_rmt_entries_heat
  ON public.raw_material_testing_entries (lower(btrim(heat_no))) WHERE heat_no IS NOT NULL;

ALTER TABLE public.raw_material_testing_entries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_rmt_entries" ON public.raw_material_testing_entries;
CREATE POLICY "auth_read_rmt_entries" ON public.raw_material_testing_entries FOR SELECT TO authenticated USING (true);

-- 2. Atomic save ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rmt_save_entries(
  p_grn_line_item_id uuid,
  p_entries          jsonb,
  p_user_id          uuid,
  p_user_name        text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_line      public.grn_line_items%ROWTYPE;
  v_grn       public.grn%ROWTYPE;
  v_type      text;
  e           jsonb;
  n           integer := 0;
  v_id        uuid;
  v_heat      text;
  v_qty       numeric;
  v_existing  public.raw_material_testing_entries%ROWTYPE;
  v_hs        public.grn_line_heat_sources%ROWTYPE;
  v_has_hs    boolean;
  v_locked    boolean;
  v_seen_heat text[] := '{}';
  v_seen_id   uuid[] := '{}';
  v_entry_id  uuid;
  v_total     numeric;
  v_received  numeric;
BEGIN
  IF p_entries IS NULL OR jsonb_typeof(p_entries) <> 'array' THEN
    RAISE EXCEPTION 'Rod entries are missing or invalid.';
  END IF;

  SELECT * INTO v_line FROM public.grn_line_items WHERE id = p_grn_line_item_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The selected receipt line was not found.';
  END IF;

  SELECT * INTO v_grn FROM public.grn WHERE id = v_line.grn_id;
  IF NOT FOUND OR lower(coalesce(v_grn.status, '')) IN ('draft', 'cancelled') THEN
    RAISE EXCEPTION 'The receipt for this line is not a submitted Goods Receipt.';
  END IF;

  IF v_line.qc_required IS NOT TRUE THEN
    RAISE EXCEPTION 'This receipt line does not require Quality Control.';
  END IF;

  SELECT t.name INTO v_type
    FROM public.inventory_items i
    LEFT JOIN public.inventory_item_types t ON t.id = i.item_type_id
   WHERE lower(btrim(i.item_code)) = lower(btrim(v_line.item_code))
   LIMIT 1;
  IF lower(btrim(coalesce(v_type, ''))) <> 'raw material' THEN
    RAISE EXCEPTION 'Item % is not a Raw Material Item. Only Raw Material receipt lines can be identified here.', v_line.item_code;
  END IF;

  v_received := coalesce(v_line.received_qty, 0);
  IF v_received <= 0 THEN
    RAISE EXCEPTION 'Nothing has been received on this line yet.';
  END IF;

  -- A line already received / decided as one lot cannot start carrying heats halfway.
  IF NOT EXISTS (SELECT 1 FROM public.grn_line_heat_sources WHERE grn_line_item_id = v_line.id)
     AND (coalesce(v_line.stock_received_qty, 0) > 0
          OR coalesce(v_line.accepted_qty, 0) > 0
          OR coalesce(v_line.rejected_qty, 0) > 0) THEN
    RAISE EXCEPTION 'This line already has a line-level Quality decision or stock receipt, so rod entries can no longer be added.';
  END IF;

  FOR e IN SELECT * FROM jsonb_array_elements(p_entries) LOOP
    n := n + 1;

    v_id   := nullif(btrim(coalesce(e->>'id', '')), '')::uuid;
    v_heat := nullif(btrim(coalesce(e->>'heat_no', '')), '');
    v_qty  := CASE WHEN nullif(btrim(coalesce(e->>'material_qty', '')), '') IS NULL
                   THEN NULL ELSE (e->>'material_qty')::numeric END;

    IF v_heat IS NULL AND v_qty IS NULL THEN
      RAISE EXCEPTION 'Rod %: enter a Heat Number or Material Qty, or remove the row.', n;
    END IF;
    IF v_qty IS NOT NULL AND v_qty <= 0 THEN
      RAISE EXCEPTION 'Rod %: Material Qty must be greater than zero.', n;
    END IF;
    IF v_qty IS NOT NULL AND v_qty <> round(v_qty, 3) THEN
      RAISE EXCEPTION 'Rod %: Material Qty allows at most 3 decimal places.', n;
    END IF;

    IF v_heat IS NOT NULL THEN
      IF lower(v_heat) = ANY (v_seen_heat) THEN
        RAISE EXCEPTION 'Rod %: Heat Number % is entered more than once in this save.', n, v_heat;
      END IF;
      v_seen_heat := v_seen_heat || lower(v_heat);

      IF EXISTS (
        SELECT 1 FROM public.raw_material_testing_entries x
         WHERE lower(btrim(x.heat_no)) = lower(v_heat) AND x.id IS DISTINCT FROM v_id
      ) OR EXISTS (
        SELECT 1 FROM public.grn_line_heat_sources h
         WHERE lower(btrim(h.heat_no)) = lower(v_heat) AND h.testing_entry_id IS DISTINCT FROM v_id
      ) THEN
        RAISE EXCEPTION 'Rod %: Heat Number % is already recorded against another rod.', n, v_heat;
      END IF;
    END IF;

    IF v_id IS NOT NULL THEN
      IF v_id = ANY (v_seen_id) THEN
        RAISE EXCEPTION 'Rod %: the same saved rod is submitted twice.', n;
      END IF;
      v_seen_id := v_seen_id || v_id;

      SELECT * INTO v_existing FROM public.raw_material_testing_entries
       WHERE id = v_id AND grn_line_item_id = v_line.id FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Rod %: the saved rod no longer exists. Reload and try again.', n;
      END IF;

      SELECT * INTO v_hs FROM public.grn_line_heat_sources WHERE testing_entry_id = v_id FOR UPDATE;
      v_has_hs := FOUND;
      v_locked := v_has_hs AND (v_hs.qc_status <> 'Pending' OR v_hs.stock_received_qty > 0);

      IF v_locked THEN
        IF v_heat IS DISTINCT FROM v_existing.heat_no OR v_qty IS DISTINCT FROM v_existing.material_qty THEN
          RAISE EXCEPTION 'Rod % (%): its Quality decision or stock receipt is recorded, so Heat Number and Material Qty can no longer change.', n, v_existing.heat_no;
        END IF;
        CONTINUE;
      END IF;

      IF v_has_hs AND (v_heat IS NULL OR v_qty IS NULL) THEN
        RAISE EXCEPTION 'Rod %: Heat Number and Material Qty cannot be cleared once recorded. Remove the rod instead.', n;
      END IF;

      IF v_heat IS DISTINCT FROM v_existing.heat_no OR v_qty IS DISTINCT FROM v_existing.material_qty THEN
        UPDATE public.raw_material_testing_entries
           SET heat_no = v_heat, material_qty = v_qty, uom = v_line.uom,
               updated_by = p_user_id, updated_by_name = p_user_name, updated_at = now()
         WHERE id = v_id;

        IF v_heat IS NOT NULL AND v_qty IS NOT NULL THEN
          IF v_has_hs THEN
            UPDATE public.grn_line_heat_sources
               SET heat_no = v_heat, material_qty = v_qty, uom = v_line.uom
             WHERE id = v_hs.id;
          ELSE
            INSERT INTO public.grn_line_heat_sources (grn_line_item_id, heat_no, material_qty, uom, testing_entry_id)
            VALUES (v_line.id, v_heat, v_qty, v_line.uom, v_id);
          END IF;
        END IF;
      END IF;
    ELSE
      INSERT INTO public.raw_material_testing_entries
        (grn_id, grn_line_item_id, heat_no, material_qty, uom, created_by, created_by_name, updated_by, updated_by_name)
      VALUES
        (v_line.grn_id, v_line.id, v_heat, v_qty, v_line.uom, p_user_id, p_user_name, p_user_id, p_user_name)
      RETURNING id INTO v_entry_id;

      IF v_heat IS NOT NULL AND v_qty IS NOT NULL THEN
        INSERT INTO public.grn_line_heat_sources (grn_line_item_id, heat_no, material_qty, uom, testing_entry_id)
        VALUES (v_line.id, v_heat, v_qty, v_line.uom, v_entry_id);
      END IF;
    END IF;
  END LOOP;

  -- Everything recorded on this line (including rows saved earlier and not in this request) must fit the Received Qty.
  SELECT coalesce(sum(material_qty), 0) INTO v_total
    FROM public.raw_material_testing_entries WHERE grn_line_item_id = v_line.id;
  v_total := v_total + coalesce((
    SELECT sum(h.material_qty) FROM public.grn_line_heat_sources h
     WHERE h.grn_line_item_id = v_line.id AND h.testing_entry_id IS NULL), 0);

  IF round(v_total, 3) > round(v_received, 3) THEN
    RAISE EXCEPTION 'Total rod quantity (%) is above the Received Qty (%) of this line. Nothing was saved.',
      v_total::double precision, v_received::double precision;
  END IF;

  RETURN jsonb_build_object('ok', true, 'rods_submitted', n, 'recorded_qty', v_total, 'received_qty', v_received);

EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'A Heat Number in this save is already recorded against another rod. Nothing was saved.';
END;
$$;

-- 3. Remove an unlocked rod -----------------------------------------------------
CREATE OR REPLACE FUNCTION public.rmt_delete_entry(
  p_entry_id uuid,
  p_user_id  uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_entry public.raw_material_testing_entries%ROWTYPE;
  v_hs    public.grn_line_heat_sources%ROWTYPE;
BEGIN
  SELECT * INTO v_entry FROM public.raw_material_testing_entries WHERE id = p_entry_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The rod was not found. It may already have been removed.';
  END IF;

  PERFORM 1 FROM public.grn_line_items WHERE id = v_entry.grn_line_item_id FOR UPDATE;

  SELECT * INTO v_hs FROM public.grn_line_heat_sources WHERE testing_entry_id = p_entry_id FOR UPDATE;
  IF FOUND THEN
    IF v_hs.qc_status <> 'Pending' OR v_hs.stock_received_qty > 0 THEN
      RAISE EXCEPTION 'Rod % cannot be removed: its Quality decision or stock receipt is recorded.', v_entry.heat_no;
    END IF;
    DELETE FROM public.grn_line_heat_sources WHERE id = v_hs.id;
  END IF;

  DELETE FROM public.raw_material_testing_entries WHERE id = p_entry_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- 4. Guard for the future sample-sending step ------------------------------------
CREATE OR REPLACE FUNCTION public.rmt_line_ready_for_sending(p_grn_line_item_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.raw_material_testing_entries WHERE grn_line_item_id = p_grn_line_item_id)
     AND NOT EXISTS (
       SELECT 1 FROM public.raw_material_testing_entries
        WHERE grn_line_item_id = p_grn_line_item_id AND (heat_no IS NULL OR material_qty IS NULL)
     );
$$;

REVOKE ALL ON FUNCTION public.rmt_save_entries(uuid, jsonb, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rmt_delete_entry(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rmt_save_entries(uuid, jsonb, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.rmt_delete_entry(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.rmt_line_ready_for_sending(uuid) TO service_role;
