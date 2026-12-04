-- Vithram ERP / BOM Phase 1. Run ONCE in Supabase SQL editor before deploying this release.
-- Safe additive migration. Existing BOM data is not modified.
-- Prerequisites: scripts 104, 105, 107, 108 and (where customized BOMs are enabled) 195.

-- Enforce the OC revision lock in the DATABASE as well as in the API.
-- Prevents stale concurrent edit/delete requests from changing an already used revision.
CREATE OR REPLACE FUNCTION public.bom_prevent_locked_revision_changes()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.locked_by_oc OR EXISTS (SELECT 1 FROM public.order_bom WHERE bom_master_id = OLD.id) THEN
      RAISE EXCEPTION 'This BOM revision is used by a Customer Order and cannot be deleted.' USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
  END IF;
  IF (OLD.locked_by_oc OR EXISTS (SELECT 1 FROM public.order_bom WHERE bom_master_id = OLD.id))
     AND NOT (NOT OLD.locked_by_oc AND NEW.locked_by_oc) THEN
    RAISE EXCEPTION 'This BOM revision is used by a Customer Order; create a new revision.' USING ERRCODE = '23514';
  END IF;
  -- Order creation may flip only lock metadata; it must not edit components or identity.
  IF NEW.locked_by_oc AND NOT OLD.locked_by_oc THEN
    IF (to_jsonb(NEW) - 'locked_by_oc' - 'locked_at' - 'updated_at')
       IS DISTINCT FROM
       (to_jsonb(OLD) - 'locked_by_oc' - 'locked_at' - 'updated_at') THEN
      RAISE EXCEPTION 'Locking a BOM revision must not modify its contents.' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS bom_master_revision_immutable ON public.bom_master;
CREATE TRIGGER bom_master_revision_immutable
  BEFORE UPDATE OR DELETE ON public.bom_master
  FOR EACH ROW EXECUTE FUNCTION public.bom_prevent_locked_revision_changes();

-- Workbook save is one Postgres transaction (not a loop of HTTP inserts/deletes).
-- This function is SECURITY INVOKER; authenticated RLS still applies to inserted rows.
-- The API resolves Product/Inventory identities before calling it; the DB re-reads
-- the Product's authoritative name/code to avoid trusting workbook header strings.
CREATE OR REPLACE FUNCTION public.bom_import_atomic(
  p_sheets jsonb,
  p_doc_no text,
  p_report_date text,
  p_rev_date text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  v_sheet jsonb;
  v_product public.product_master%ROWTYPE;
  v_num integer;
  v_rev text;
  v_bom public.bom_master%ROWTYPE;
  v_result jsonb := '[]'::jsonb;
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  IF p_sheets IS NULL OR jsonb_typeof(p_sheets) <> 'array' OR jsonb_array_length(p_sheets) = 0 THEN
    RAISE EXCEPTION 'No BOM sheets to import.' USING ERRCODE = '22023';
  END IF;
  IF NULLIF(btrim(p_report_date), '') IS NULL OR NULLIF(btrim(p_rev_date), '') IS NULL THEN
    RAISE EXCEPTION 'BOM Date and Rev Date are mandatory.' USING ERRCODE = '22023';
  END IF;

  -- Serialise workbook saves with each other; a failed sheet rolls all prior sheets back.
  PERFORM pg_advisory_xact_lock(hashtext('vithram_bom_atomic_import'));
  FOR v_sheet IN SELECT value FROM jsonb_array_elements(p_sheets) LOOP
    IF jsonb_typeof(v_sheet) <> 'object' OR jsonb_typeof(v_sheet->'rows') <> 'array'
       OR jsonb_array_length(v_sheet->'rows') = 0 THEN
      RAISE EXCEPTION 'Each imported BOM must contain component rows.' USING ERRCODE = '22023';
    END IF;
    v_id := (v_sheet->>'product_id')::uuid;
    SELECT * INTO v_product FROM public.product_master WHERE id = v_id;
    IF NOT FOUND OR NULLIF(btrim(v_product.product_code), '') IS NULL
       OR NULLIF(btrim(v_product.product_name), '') IS NULL THEN
      RAISE EXCEPTION 'An imported Product is missing or has no valid Product Code/Name.' USING ERRCODE = '22023';
    END IF;

    SELECT COALESCE(MAX(rev_no::integer), -1) + 1 INTO v_num
    FROM public.bom_master
    WHERE product_id = v_product.id AND rev_no ~ '^[0-9]+$';
    v_rev := lpad(v_num::text, 2, '0');

    INSERT INTO public.bom_master
      (product_id, product_name, product_code, doc_no, rev_no, report_date, rev_date, rows, created_by)
    VALUES
      (v_product.id, v_product.product_name, v_product.product_code,
       NULLIF(btrim(p_doc_no), ''), v_rev, p_report_date, p_rev_date, v_sheet->'rows', auth.uid())
    RETURNING * INTO v_bom;
    v_result := v_result || jsonb_build_array(to_jsonb(v_bom));
  END LOOP;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.bom_import_atomic(jsonb, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bom_import_atomic(jsonb, text, text, text) TO authenticated;
