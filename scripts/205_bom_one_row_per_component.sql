-- Vithram BOM: one Inventory component per saved BOM revision.
-- Deploy AFTER 203 and 204 when consolidating migrations.
-- Existing saved BOMs are not rewritten. New/changed component sets must comply.
CREATE OR REPLACE FUNCTION public.bom_require_unique_components()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_duplicate text;
BEGIN
  -- Do not invalidate historical BOMs when metadata (e.g., an OC lock) is updated.
  IF TG_OP = 'UPDATE' AND NEW.rows IS NOT DISTINCT FROM OLD.rows THEN
    RETURN NEW;
  END IF;
  IF jsonb_typeof(NEW.rows) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'BOM component rows must be an array.' USING ERRCODE = '23514';
  END IF;
  -- Check both canonical Inventory identity and normalized item code.
  -- This also guards legacy rows that have Item Code but no Inventory ID.
  SELECT min(coalesce(NULLIF(btrim(r->>'item_code'), ''), NULLIF(btrim(r->>'item_id'), ''), '?'))
    INTO v_duplicate
    FROM jsonb_array_elements(NEW.rows) AS r
   GROUP BY lower(btrim(r->>'item_code'))
  HAVING count(*) > 1
   LIMIT 1;
  IF v_duplicate IS NULL THEN
    SELECT min(coalesce(NULLIF(btrim(r->>'item_code'), ''), NULLIF(btrim(r->>'item_id'), ''), '?'))
      INTO v_duplicate
      FROM jsonb_array_elements(NEW.rows) AS r
     WHERE NULLIF(btrim(r->>'item_id'), '') IS NOT NULL
     GROUP BY btrim(r->>'item_id')
    HAVING count(*) > 1
     LIMIT 1;
  END IF;
  IF v_duplicate IS NOT NULL THEN
    RAISE EXCEPTION 'Duplicate BOM component "%": use one row with the complete per-Product Quantity.', v_duplicate
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS bom_master_one_row_per_component ON public.bom_master;
CREATE TRIGGER bom_master_one_row_per_component
  BEFORE INSERT OR UPDATE OF rows ON public.bom_master
  FOR EACH ROW EXECUTE FUNCTION public.bom_require_unique_components();
