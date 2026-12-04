-- 215: Explicit Customer Shortage / Min Max Stock Need PO rows and atomic release.
-- Apply after 204-214 on a backed-up TEST database. No Inventory stock movement.
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS stock_need_id uuid REFERENCES public.min_max_stock_needs(id);

CREATE TABLE IF NOT EXISTS public.purchase_order_source_claims (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 po_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE RESTRICT,
 source_type text NOT NULL CHECK(source_type IN ('Customer Shortage','Stock Replenishment')),
 shortage_need_id uuid REFERENCES public.oc_customer_shortage_needs(id) ON DELETE RESTRICT,
 stock_need_id uuid REFERENCES public.min_max_stock_needs(id) ON DELETE RESTRICT,
 inventory_item_id uuid NOT NULL REFERENCES public.inventory_items(id),
 quantity numeric(18,4) NOT NULL CHECK(quantity>0),
 status text NOT NULL DEFAULT 'Released' CHECK(status IN ('Released','Cancelled')),
 actor_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((source_type='Customer Shortage' AND shortage_need_id IS NOT NULL AND stock_need_id IS NULL)
    OR (source_type='Stock Replenishment' AND stock_need_id IS NOT NULL AND shortage_need_id IS NULL)),
 UNIQUE(po_id,shortage_need_id), UNIQUE(po_id,stock_need_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_purchase_claim_per_oc_need
 ON public.purchase_order_source_claims(shortage_need_id) WHERE status='Released' AND shortage_need_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS one_active_purchase_claim_per_stock_need
 ON public.purchase_order_source_claims(stock_need_id) WHERE status='Released' AND stock_need_id IS NOT NULL;
ALTER TABLE public.purchase_order_source_claims ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS po_source_claims_read ON public.purchase_order_source_claims;
CREATE POLICY po_source_claims_read ON public.purchase_order_source_claims FOR SELECT TO authenticated USING(true);

CREATE OR REPLACE FUNCTION public.release_source_linked_purchase_order(p_po_id uuid,p_actor uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
 po public.purchase_orders%ROWTYPE;
 need public.oc_customer_shortage_needs%ROWTYPE;
 sn public.min_max_stock_needs%ROWTYPE;
 conf public.oc_bom_line_confirmations%ROWTYPE;
 row_json jsonb;
 component jsonb;
 item public.inventory_items%ROWTYPE;
 stored_id uuid;
 expected_count int;
 actual_count int;
 required numeric;
 covered numeric;
 proposed numeric;
 source_ids uuid[];
 v_items jsonb;
BEGIN
 IF p_actor IS NULL THEN RAISE EXCEPTION 'Signed-in user required'; END IF;
 -- Serialize release attempts for a given PO; need-level FOR UPDATE below serializes competing drafts.
 SELECT * INTO po FROM public.purchase_orders WHERE id=p_po_id FOR UPDATE;
 IF NOT FOUND OR po.status NOT IN ('Draft','Planned') THEN RAISE EXCEPTION 'Only a saved Draft can be released.'; END IF;
 IF po.source_type NOT IN ('Customer Shortage','Stock Replenishment') THEN RAISE EXCEPTION 'This is not a source-linked PO.'; END IF;
 IF po.supplier_id IS NULL OR po.supply_type NOT IN ('Within State','Interstate') THEN
    RAISE EXCEPTION 'Supplier and Supply Type must be selected before Release PO.';
 END IF;
 IF jsonb_typeof(po.line_items::jsonb)<>'array' THEN RAISE EXCEPTION 'Saved PO Item rows are invalid.'; END IF;
 v_items:=po.line_items::jsonb;
 IF po.source_type='Customer Shortage' THEN
   IF po.order_id IS NULL OR jsonb_typeof(po.selected_shortage_need_ids::jsonb)<>'array' THEN
      RAISE EXCEPTION 'Select exactly one OC and its saved component needs.';
   END IF;
   SELECT array_agg(DISTINCT v::uuid ORDER BY v::uuid),count(*) INTO source_ids,expected_count
     FROM jsonb_array_elements_text(po.selected_shortage_need_ids::jsonb) t(v);
   IF coalesce(expected_count,0)=0 OR cardinality(source_ids)<>expected_count THEN RAISE EXCEPTION 'Select one or more distinct saved OC component needs.'; END IF;
   SELECT count(*) INTO actual_count FROM jsonb_array_elements(v_items);
   IF actual_count<>expected_count THEN RAISE EXCEPTION 'PO Items must contain exactly one row per selected saved component need.'; END IF;
   -- For update all selected needs in stable ID order to prevent competing release races.
   FOR need IN SELECT * FROM public.oc_customer_shortage_needs WHERE id=ANY(source_ids) ORDER BY id FOR UPDATE LOOP
     IF need.order_id<>po.order_id OR NOT need.planning_confirmed OR lower(trim(need.preferred_method))<>'purchase' OR need.qty_to_order<=0 THEN
       RAISE EXCEPTION 'Component need % is not an eligible Planning-confirmed Purchase need.',need.id;
     END IF;
     IF EXISTS(SELECT 1 FROM public.purchase_order_source_claims WHERE shortage_need_id=need.id AND status='Released')
       OR EXISTS(SELECT 1 FROM public.work_order_source_claims WHERE shortage_need_id=need.id AND status='Released') THEN
       RAISE EXCEPTION 'Another released PO already claims component need %.',need.id;
     END IF;
     SELECT * INTO conf FROM public.oc_bom_line_confirmations WHERE id=need.confirmation_id FOR SHARE;
     IF NOT FOUND OR conf.order_id<>need.order_id OR conf.line_index<>need.oc_line_index THEN RAISE EXCEPTION 'The OC BOM source has changed.'; END IF;
     SELECT value INTO component FROM jsonb_array_elements(conf.component_snapshot) x(value)
       WHERE coalesce(value->>'pos_no',value->>'line_no',value->>'bom_line_no')=need.bom_line_no;
     IF component IS NULL OR (component->>'item_id')::uuid<>need.inventory_item_id OR
       (SELECT count(*) FROM jsonb_array_elements(conf.component_snapshot) x(value)
        WHERE coalesce(value->>'pos_no',value->>'line_no',value->>'bom_line_no')=need.bom_line_no)<>1 THEN
        RAISE EXCEPTION 'Saved BOM component identity is missing or ambiguous.'; END IF;
     SELECT * INTO item FROM public.inventory_items WHERE id=need.inventory_item_id;
     IF NOT FOUND OR lower(coalesce(item.status,''))<>'active' THEN RAISE EXCEPTION 'Linked Inventory Item is inactive or missing.'; END IF;
     -- A new reservation/issue changes the physical uncovered requirement: do not release a stale Draft.
     required:=(component->>'qty')::numeric*conf.order_qty;
     SELECT coalesce(sum(reserved_qty),0) INTO covered FROM public.oc_component_source_reservations
       WHERE confirmation_id=conf.id AND bom_line_no=need.bom_line_no;
     proposed:=greatest(0,required-covered);
     IF abs(proposed-need.qty_to_order)>0.00001 THEN
       RAISE EXCEPTION 'Component need % quantity changed from % to %: Planning must refresh/reconfirm before Purchase releases.',need.id,need.qty_to_order,proposed;
     END IF;
     SELECT value INTO row_json FROM jsonb_array_elements(v_items) x(value)
       WHERE value->>'shortage_need_id'=need.id::text;
     IF row_json IS NULL OR (SELECT count(*) FROM jsonb_array_elements(v_items) x(value) WHERE value->>'shortage_need_id'=need.id::text)<>1
       OR upper(trim(row_json->>'item_code'))<>upper(trim(need.item_code))
       OR lower(trim(row_json->>'uom'))<>lower(trim(need.uom))
       OR (row_json->>'po_qty')::numeric<>need.qty_to_order THEN
       RAISE EXCEPTION 'PO row for need % must retain its exact Item, UOM and full current Qty to order.',need.id;
     END IF;
     IF coalesce((row_json->>'rate')::numeric,0)<=0 THEN RAISE EXCEPTION 'Enter a positive Rate for %.',need.item_code; END IF;
     INSERT INTO public.purchase_order_source_claims(po_id,source_type,shortage_need_id,inventory_item_id,quantity,actor_id)
      VALUES(po.id,'Customer Shortage',need.id,need.inventory_item_id,need.qty_to_order,p_actor);
   END LOOP;
   SELECT count(*) INTO actual_count FROM public.oc_customer_shortage_needs WHERE id=ANY(source_ids);
   IF actual_count<>expected_count THEN RAISE EXCEPTION 'A selected component need no longer exists.'; END IF;
 ELSE
   IF po.stock_need_id IS NULL THEN RAISE EXCEPTION 'Select a saved Stock Need No.'; END IF;
   SELECT * INTO sn FROM public.min_max_stock_needs WHERE id=po.stock_need_id FOR UPDATE;
   IF NOT FOUND OR sn.status<>'Awaiting order' OR lower(trim(sn.preferred_method))<>'purchase' OR sn.required_quantity<=0 THEN
     RAISE EXCEPTION 'Stock Need is no longer an eligible unclaimed Purchase need.';
   END IF;
   IF EXISTS(SELECT 1 FROM public.purchase_order_source_claims WHERE stock_need_id=sn.id AND status='Released')
     OR EXISTS(SELECT 1 FROM public.work_order_source_claims WHERE stock_need_id=sn.id AND status='Released') THEN
     RAISE EXCEPTION 'Another released PO already claims this Stock Need.';
   END IF;
   SELECT * INTO item FROM public.inventory_items WHERE id=sn.item_id;
   IF NOT FOUND OR lower(coalesce(item.status,''))<>'active' THEN RAISE EXCEPTION 'Saved Stock Need Item is inactive or missing.'; END IF;
   IF jsonb_array_length(v_items)<>1 THEN RAISE EXCEPTION 'Stock Replenishment must have exactly one linked Item row.'; END IF;
   row_json:=v_items->0;
   IF row_json->>'stock_need_id'<>sn.id::text OR upper(trim(row_json->>'item_code'))<>upper(trim(item.item_code))
     OR lower(trim(row_json->>'uom'))<>lower(trim(sn.uom)) OR (row_json->>'po_qty')::numeric<>sn.required_quantity THEN
      RAISE EXCEPTION 'Stock Need Item, UOM or full quantity changed; reopen the saved Draft before Release.';
   END IF;
   IF coalesce((row_json->>'rate')::numeric,0)<=0 THEN RAISE EXCEPTION 'Enter a positive purchase Rate.'; END IF;
   INSERT INTO public.purchase_order_source_claims(po_id,source_type,stock_need_id,inventory_item_id,quantity,actor_id)
    VALUES(po.id,'Stock Replenishment',sn.id,sn.item_id,sn.required_quantity,p_actor);
   UPDATE public.min_max_stock_needs SET status='Linked',updated_at=now() WHERE id=sn.id;
 END IF;
 -- Same transaction: if this status update fails, all claims roll back too.
 UPDATE public.purchase_orders SET status='Released',released_at=now(),released_by=p_actor,updated_by=p_actor
   WHERE id=po.id AND status IN ('Draft','Planned');
 RETURN jsonb_build_object('id',po.id,'po_number',po.po_number,'status','Released');
END $$;
REVOKE ALL ON FUNCTION public.release_source_linked_purchase_order(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.release_source_linked_purchase_order(uuid,uuid) TO service_role;
