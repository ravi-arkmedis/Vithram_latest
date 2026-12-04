-- 213: Explicit Planning confirmation for one saved OC BOM component.
-- Requires 204-212. TEST DATABASE FIRST. This does not post stock or release PO/WO.
-- One source-linked need per confirmed BOM line. It cannot be manufactured from a preview.
-- Production-source, reservation, and release coverage integration is a separate gate.
CREATE OR REPLACE FUNCTION public.confirm_oc_component_customer_shortage(
  p_confirmation_id uuid, p_bom_line_no text, p_user_id uuid
) RETURNS public.oc_customer_shortage_needs
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  c public.oc_bom_line_confirmations%ROWTYPE;
  result public.oc_customer_shortage_needs%ROWTYPE;
  component jsonb;
  matches integer;
  item public.inventory_items%ROWTYPE;
  item_uom text;
  method text;
  component_qty numeric;
  physical_covered numeric;
  required_total numeric;
  shortage numeric;
BEGIN
  IF p_user_id IS NULL OR p_bom_line_no IS NULL OR btrim(p_bom_line_no)='' THEN
    RAISE EXCEPTION 'A signed-in Planning user and BOM Line No. are required.';
  END IF;
  -- Serialize duplicate clicks and competing confirmations for this exact OC component.
  PERFORM pg_advisory_xact_lock(hashtext(p_confirmation_id::text || ':' || p_bom_line_no));
  SELECT * INTO c FROM public.oc_bom_line_confirmations WHERE id=p_confirmation_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Confirm this OC Product line BOM revision first.'; END IF;
  SELECT * INTO result FROM public.oc_customer_shortage_needs
    WHERE confirmation_id=p_confirmation_id AND bom_line_no=p_bom_line_no FOR UPDATE;
  IF FOUND THEN RETURN result; END IF;
  SELECT count(*),(jsonb_agg(value)->0) INTO matches,component
    FROM jsonb_array_elements(c.component_snapshot) x(value)
    WHERE coalesce(value->>'pos_no',value->>'line_no',value->>'bom_line_no','')=p_bom_line_no;
  IF matches<>1 THEN RAISE EXCEPTION 'Selected BOM line does not resolve uniquely in the confirmed revision.'; END IF;
  SELECT * INTO item FROM public.inventory_items WHERE id=(component->>'item_id')::uuid FOR SHARE;
  IF NOT FOUND OR lower(coalesce(item.status,''))<>'active' THEN
    RAISE EXCEPTION 'Component is not an active Inventory Item.';
  END IF;
  SELECT abbreviation INTO item_uom FROM public.inventory_uoms WHERE id=item.uom_id;
  IF item_uom IS NULL OR (nullif(btrim(coalesce(component->>'uom','')),'') IS NOT NULL
    AND lower(btrim(component->>'uom'))<>lower(btrim(item_uom))) THEN
    RAISE EXCEPTION 'BOM component UOM does not match Inventory; correct it through BOM Master.';
  END IF;
  SELECT name INTO method FROM public.inventory_fulfillment_methods WHERE id=item.fulfillment_method_id;
  IF method IS NULL OR method NOT IN ('Purchase','Production — In-House','Production — Outsourced') THEN
    RAISE EXCEPTION 'Component does not have an approved Preferred Fulfillment Method.';
  END IF;
  component_qty := (component->>'qty')::numeric;
  IF component_qty IS NULL OR component_qty<=0 THEN RAISE EXCEPTION 'Invalid BOM component quantity.'; END IF;
  required_total := component_qty*c.order_qty;
  -- reserved_qty is total source-linked coverage, including any quantity already issued;
  -- subtract it ONCE, rather than double-subtracting issued_qty.
  SELECT coalesce(sum(reserved_qty),0) INTO physical_covered
    FROM public.oc_component_source_reservations
    WHERE confirmation_id=c.id AND bom_line_no=p_bom_line_no AND inventory_item_id=item.id;
  IF physical_covered>required_total THEN RAISE EXCEPTION 'OC source reservation exceeds required BOM quantity; correct stock links.'; END IF;
  shortage := greatest(0,required_total-physical_covered);
  IF shortage<=0 THEN RAISE EXCEPTION 'This component has no uncovered physical shortage.'; END IF;
  INSERT INTO public.oc_customer_shortage_needs(order_id,confirmation_id,oc_line_index,bom_line_no,
    inventory_item_id,item_code,item_name,uom,preferred_method,qty_to_order,
    planning_confirmed,confirmed_by,confirmed_at)
  VALUES(c.order_id,c.id,c.line_index,p_bom_line_no,item.id,item.item_code,item.item_name,
    item_uom,method,shortage,true,p_user_id,now()) RETURNING * INTO result;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.confirm_oc_component_customer_shortage(uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.confirm_oc_component_customer_shortage(uuid,text,uuid) TO service_role;
