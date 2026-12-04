-- 206 — BOM Explosion: deliberate OC-line revision confirmation and one-unit assembly.
-- Prerequisites: 195, 204, 205. Apply only after backing up the TEST database.
-- Existing orders/order_bom records are not rewritten or deleted.
CREATE TABLE IF NOT EXISTS public.oc_bom_line_confirmations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  line_index integer NOT NULL CHECK(line_index >= 0),
  finished_item_id text NOT NULL,
  bom_master_id uuid NOT NULL REFERENCES public.bom_master(id) ON DELETE RESTRICT,
  bom_rev_no text NOT NULL,
  order_qty numeric NOT NULL CHECK(order_qty > 0),
  -- The exact saved BOM lines at confirmation time; no recalculation from 'latest' on refresh.
  component_snapshot jsonb NOT NULL,
  confirmed_by uuid,
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(order_id,line_index)
);
CREATE INDEX IF NOT EXISTS idx_oc_bom_line_confirmations_bom ON public.oc_bom_line_confirmations(bom_master_id);
ALTER TABLE public.oc_bom_line_confirmations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS oc_bom_line_confirmations_read ON public.oc_bom_line_confirmations;
CREATE POLICY oc_bom_line_confirmations_read ON public.oc_bom_line_confirmations FOR SELECT TO authenticated USING (true);

CREATE TABLE IF NOT EXISTS public.oc_bom_unit_assemblies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  confirmation_id uuid NOT NULL REFERENCES public.oc_bom_line_confirmations(id) ON DELETE RESTRICT,
  unit_number integer NOT NULL CHECK(unit_number > 0),
  assembly_order_id uuid NOT NULL UNIQUE REFERENCES public.assembly_orders(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(confirmation_id,unit_number)
);
ALTER TABLE public.oc_bom_unit_assemblies ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS oc_bom_unit_assemblies_read ON public.oc_bom_unit_assemblies;
CREATE POLICY oc_bom_unit_assemblies_read ON public.oc_bom_unit_assemblies FOR SELECT TO authenticated USING (true);

CREATE OR REPLACE FUNCTION public.confirm_oc_line_bom_revision(
  p_order_id uuid, p_line_index integer, p_bom_id uuid, p_user_id uuid DEFAULT NULL
) RETURNS public.oc_bom_line_confirmations
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_bom public.bom_master%ROWTYPE;
  v_line jsonb;
  v_code text;
  v_kind text;
  v_qty numeric;
  v_rows jsonb;
  v_match_id uuid;
  v_result public.oc_bom_line_confirmations;
  v_existing public.oc_bom_line_confirmations;
BEGIN
  IF p_line_index < 0 THEN RAISE EXCEPTION 'Invalid OC Product line.'; END IF;
  SELECT * INTO v_order FROM public.orders WHERE id=p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Customer Order not found.'; END IF;
  v_line := v_order.line_items->p_line_index;
  IF v_line IS NULL OR v_line->>'lineType'='component' THEN RAISE EXCEPTION 'Select a valid OC Product line.'; END IF;
  v_code := btrim(coalesce(v_line->>'productCode',v_line->>'product_code',''));
  v_kind := coalesce(v_line->>'productKind','standard');
  v_qty := nullif(v_line->>'quantity','')::numeric;
  IF v_qty IS NULL OR v_qty <= 0 THEN RAISE EXCEPTION 'OC line quantity must be positive.'; END IF;
  SELECT * INTO v_bom FROM public.bom_master WHERE id=p_bom_id FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Selected BOM revision does not exist.'; END IF;
  IF v_kind='customized' THEN
    IF v_bom.bom_kind <> 'customized' OR upper(btrim(coalesce(v_bom.customized_item_id,''))) <> upper(v_code)
      THEN RAISE EXCEPTION 'Customized OC line requires its own matching Customized Item ID BOM.'; END IF;
    IF nullif(v_line->>'customConfigId','') IS NOT NULL AND v_bom.customized_item_config_id IS DISTINCT FROM (v_line->>'customConfigId')::uuid
      THEN RAISE EXCEPTION 'Customized BOM does not belong to this OC configuration.'; END IF;
  ELSE
    SELECT id INTO v_match_id FROM public.product_master WHERE upper(product_code)=upper(v_code) LIMIT 1;
    IF v_match_id IS NULL OR v_bom.bom_kind <> 'standard' OR v_bom.product_id IS DISTINCT FROM v_match_id
      THEN RAISE EXCEPTION 'Standard BOM does not belong to the selected Product.'; END IF;
  END IF;
  v_rows := v_bom.rows;
  IF jsonb_typeof(v_rows) <> 'array' OR jsonb_array_length(v_rows)=0 THEN RAISE EXCEPTION 'Selected BOM has no component rows.'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(v_rows) x WHERE nullif(btrim(coalesce(x->>'item_id','')),'') IS NULL OR coalesce((x->>'qty')::numeric,0)<=0)
    THEN RAISE EXCEPTION 'BOM contains an unresolved or nonpositive component.'; END IF;
  IF (SELECT count(*) FROM jsonb_array_elements(v_rows) x) <> (SELECT count(DISTINCT x->>'item_id') FROM jsonb_array_elements(v_rows) x)
    THEN RAISE EXCEPTION 'BOM contains repeated components. Correct its unused revision before confirmation.'; END IF;
  IF EXISTS(
    SELECT 1 FROM jsonb_array_elements(v_rows) x
    LEFT JOIN public.inventory_items i ON i.id=(x->>'item_id')::uuid
    LEFT JOIN public.inventory_uoms u ON u.id=i.uom_id
    WHERE i.id IS NULL OR (nullif(btrim(coalesce(x->>'uom','')),'') IS NOT NULL
       AND lower(btrim(x->>'uom')) <> lower(btrim(coalesce(u.abbreviation,'')))
  ) THEN RAISE EXCEPTION 'BOM has an invalid Inventory identity or mismatched UOM. Correct it through BOM Master.'; END IF;
  SELECT * INTO v_existing FROM public.oc_bom_line_confirmations WHERE order_id=p_order_id AND line_index=p_line_index;
  IF FOUND THEN
    IF v_existing.bom_master_id=p_bom_id AND upper(v_existing.finished_item_id)=upper(v_code) THEN RETURN v_existing; END IF;
    RAISE EXCEPTION 'This OC Product line is already confirmed. Its BOM revision cannot be changed.';
  END IF;
  INSERT INTO public.oc_bom_line_confirmations(order_id,line_index,finished_item_id,bom_master_id,bom_rev_no,order_qty,component_snapshot,confirmed_by)
  VALUES(p_order_id,p_line_index,v_code,p_bom_id,v_bom.rev_no,v_qty,v_rows,p_user_id) RETURNING * INTO v_result;
  UPDATE public.bom_master SET locked_by_oc=true, locked_at=coalesce(locked_at,now()) WHERE id=p_bom_id AND coalesce(locked_by_oc,false)=false;
  RETURN v_result;
END $$;

CREATE OR REPLACE FUNCTION public.create_oc_line_unit_assembly_orders(p_confirmation_id uuid,p_user_id uuid DEFAULT NULL)
RETURNS TABLE(assembly_order_id uuid,asm_number text,unit_number integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  v_confirm public.oc_bom_line_confirmations;
  v_order public.orders%ROWTYPE;
  v_count integer;
  v_i integer;
  v_asm public.assembly_orders%ROWTYPE;
  v_sub jsonb;
BEGIN
  -- Serializes concurrent create/retry requests and assembly numbering.
  PERFORM pg_advisory_xact_lock(hashtext(p_confirmation_id::text));
  PERFORM pg_advisory_xact_lock(hashtext('vithram_assembly_number_sequence'));
  SELECT * INTO v_confirm FROM public.oc_bom_line_confirmations WHERE id=p_confirmation_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Confirm the OC line BOM before creating Assembly Orders.'; END IF;
  SELECT * INTO v_order FROM public.orders WHERE id=v_confirm.order_id FOR UPDATE;
  IF trunc(v_confirm.order_qty) <> v_confirm.order_qty OR v_confirm.order_qty > 500
    THEN RAISE EXCEPTION 'One-unit Assembly Orders require a whole-number quantity of 1 to 500.'; END IF;
  v_count := v_confirm.order_qty::integer;
  IF EXISTS(SELECT 1 FROM public.oc_bom_unit_assemblies WHERE confirmation_id=p_confirmation_id) THEN
    IF (SELECT count(*) FROM public.oc_bom_unit_assemblies WHERE confirmation_id=p_confirmation_id) <> v_count
      THEN RAISE EXCEPTION 'Incomplete previously saved Assembly set. Contact administrator; no new orders were created.'; END IF;
    RETURN QUERY SELECT x.assembly_order_id,a.asm_number,x.unit_number FROM public.oc_bom_unit_assemblies x
      JOIN public.assembly_orders a ON a.id=x.assembly_order_id WHERE x.confirmation_id=p_confirmation_id ORDER BY x.unit_number;
    RETURN;
  END IF;
  -- Never create a packing material as an assembly issue requirement.
  SELECT coalesce(jsonb_agg(jsonb_build_object('component_code',i.item_code,'component_name',i.item_name,
     'qty_required',(x.value->>'qty')::numeric,'qty_available',0,'uom',u.abbreviation,'inventory_item_id',i.id,'bom_line_no',coalesce(x.value->>'pos_no',x.value->>'line_no'))),'[]'::jsonb)
    INTO v_sub FROM jsonb_array_elements(v_confirm.component_snapshot) x
    JOIN public.inventory_items i ON i.id=(x.value->>'item_id')::uuid
    LEFT JOIN public.inventory_item_types t ON t.id=i.item_type_id
    LEFT JOIN public.inventory_uoms u ON u.id=i.uom_id
    WHERE coalesce(lower(t.name),'') <> 'packing material';
  FOR v_i IN 1..v_count LOOP
    INSERT INTO public.assembly_orders(asm_number,order_id,order_number,customer_order_no,customer_name,
      component_code,component_name,assembly_qty,uom,status,sub_components,created_by,updated_by)
    VALUES('',v_confirm.order_id,v_order.order_number,v_order.order_number,v_order.customer_name,
      v_confirm.finished_item_id,coalesce(v_order.line_items->v_confirm.line_index->>'productDescription',v_confirm.finished_item_id),
      1,'Nos','Pending',v_sub,p_user_id,p_user_id)
    RETURNING * INTO v_asm;
    INSERT INTO public.oc_bom_unit_assemblies(confirmation_id,unit_number,assembly_order_id)
      VALUES(p_confirmation_id,v_i,v_asm.id);
  END LOOP;
  RETURN QUERY SELECT x.assembly_order_id,a.asm_number,x.unit_number FROM public.oc_bom_unit_assemblies x
    JOIN public.assembly_orders a ON a.id=x.assembly_order_id WHERE x.confirmation_id=p_confirmation_id ORDER BY x.unit_number;
END $$;

REVOKE ALL ON FUNCTION public.confirm_oc_line_bom_revision(uuid,integer,uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_oc_line_unit_assembly_orders(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.confirm_oc_line_bom_revision(uuid,integer,uuid,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_oc_line_unit_assembly_orders(uuid,uuid) TO service_role;

-- Backfill only unambiguous legacy orders with one Product line, whose saved
-- order_bom already refers to an exact historical standard BOM revision.
-- Multi-line and customized legacy cases are intentionally NOT guessed.
INSERT INTO public.oc_bom_line_confirmations
(order_id,line_index,finished_item_id,bom_master_id,bom_rev_no,order_qty,component_snapshot,confirmed_at)
SELECT o.id, x.ord::integer-1, b.product_code, b.bom_master_id, m.rev_no,
       b.order_qty, m.rows, coalesce(b.created_at,o.created_at)
FROM public.orders o
JOIN public.order_bom b ON b.order_id=o.id
JOIN public.bom_master m ON m.id=b.bom_master_id AND m.bom_kind='standard' AND m.product_id=b.product_id
CROSS JOIN LATERAL jsonb_array_elements(o.line_items) WITH ORDINALITY x(line,ord)
WHERE x.line->>'lineType' IS DISTINCT FROM 'component'
  AND upper(coalesce(x.line->>'productCode', x.line->>'product_code',''))=upper(b.product_code)
  AND (SELECT count(*) FROM jsonb_array_elements(o.line_items) l WHERE l->>'lineType' IS DISTINCT FROM 'component')=1
  AND jsonb_typeof(m.rows)='array' AND jsonb_array_length(m.rows)>0
  AND NOT EXISTS(SELECT 1 FROM public.oc_bom_line_confirmations c WHERE c.order_id=o.id)
ON CONFLICT(order_id,line_index) DO NOTHING;
