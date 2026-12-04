-- 224: exact unfulfilled PO replacement quantities.
-- Requires migrations 218, 219, 220, 221 and the claim-granular GRN migration 223.
-- Does not assume Item Code is a unique PO requirement; cancellation event receipts
-- must be verified against the same saved source claim. No stock changes here.
-- Historical unattributed receipts must be reconciled before cancellation.
CREATE OR REPLACE FUNCTION public.prevent_unreconciled_source_replacement()
 RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE v_prior numeric; v_original numeric;
BEGIN
 IF TG_TABLE_NAME <> 'purchase_order_source_claims' THEN RETURN NEW; END IF;
 IF NEW.source_type='Customer Shortage' THEN
   SELECT qty_to_order INTO v_original FROM public.oc_customer_shortage_needs WHERE id=NEW.shortage_need_id FOR UPDATE;
 ELSE
   SELECT required_quantity INTO v_original FROM public.min_max_stock_needs WHERE id=NEW.stock_need_id FOR UPDATE;
 END IF;
 IF v_original IS NULL THEN RAISE EXCEPTION 'Replacement source need is missing.'; END IF;
 SELECT coalesce(sum(e.received_or_completed_quantity),0) INTO v_prior
   FROM public.source_linked_order_cancellation_events e
   WHERE e.order_kind='PO' AND e.source_type=NEW.source_type
     AND e.source_need_id=coalesce(NEW.shortage_need_id,NEW.stock_need_id);
 IF v_prior>v_original OR NEW.quantity<>greatest(0,v_original-v_prior) THEN
   RAISE EXCEPTION 'PO replacement must use exactly the saved outstanding balance %. Submitted %.',
      greatest(0,v_original-v_prior),NEW.quantity;
 END IF;
 RETURN NEW;
END $$;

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
 v_canceled_received numeric;
 v_expected numeric;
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
     -- A cancelled PO's effective created GRNs remain physically received.
     -- Reordering only the unfulfilled portion cannot create duplicate supply.
     SELECT coalesce(sum(e.received_or_completed_quantity),0) INTO v_canceled_received
       FROM public.source_linked_order_cancellation_events e
       WHERE e.order_kind='PO' AND e.source_type='Customer Shortage'
         AND e.source_need_id=need.id;
     v_expected:=greatest(0,need.qty_to_order-v_canceled_received);
     IF v_expected<=0 OR v_expected>proposed THEN
       RAISE EXCEPTION 'Replacement quantity for OC need % is no longer eligible: outstanding %, physical shortage %.',need.id,v_expected,proposed;
     END IF;
     IF abs(proposed-need.qty_to_order)>0.00001 AND v_canceled_received=0 THEN
       RAISE EXCEPTION 'Component need % quantity changed from % to %: Planning must refresh/reconfirm before Purchase releases.',need.id,need.qty_to_order,proposed;
     END IF;
     SELECT value INTO row_json FROM jsonb_array_elements(v_items) x(value)
       WHERE value->>'shortage_need_id'=need.id::text;
     IF row_json IS NULL OR (SELECT count(*) FROM jsonb_array_elements(v_items) x(value) WHERE value->>'shortage_need_id'=need.id::text)<>1
       OR upper(trim(row_json->>'item_code'))<>upper(trim(need.item_code))
       OR lower(trim(row_json->>'uom'))<>lower(trim(need.uom))
       OR (row_json->>'po_qty')::numeric<>v_expected THEN
       RAISE EXCEPTION 'PO row for need % must retain its exact Item, UOM and full current Qty to order.',need.id;
     END IF;
     IF coalesce((row_json->>'rate')::numeric,0)<=0 THEN RAISE EXCEPTION 'Enter a positive Rate for %.',need.item_code; END IF;
     INSERT INTO public.purchase_order_source_claims(po_id,source_type,shortage_need_id,inventory_item_id,quantity,actor_id)
      VALUES(po.id,'Customer Shortage',need.id,need.inventory_item_id,v_expected,p_actor);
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
   SELECT coalesce(sum(e.received_or_completed_quantity),0) INTO v_canceled_received
     FROM public.source_linked_order_cancellation_events e
     WHERE e.order_kind='PO' AND e.source_type='Stock Replenishment' AND e.source_need_id=sn.id;
   v_expected:=greatest(0,sn.required_quantity-v_canceled_received);
   IF v_expected<=0 THEN RAISE EXCEPTION 'Stock Need has already been fully received; no replacement supply required.'; END IF;
   IF jsonb_array_length(v_items)<>1 THEN RAISE EXCEPTION 'Stock Replenishment must have exactly one linked Item row.'; END IF;
   row_json:=v_items->0;
   IF row_json->>'stock_need_id'<>sn.id::text OR upper(trim(row_json->>'item_code'))<>upper(trim(item.item_code))
     OR lower(trim(row_json->>'uom'))<>lower(trim(sn.uom)) OR (row_json->>'po_qty')::numeric<>v_expected THEN
      RAISE EXCEPTION 'Stock Need Item, UOM or full quantity changed; reopen the saved Draft before Release.';
   END IF;
   IF coalesce((row_json->>'rate')::numeric,0)<=0 THEN RAISE EXCEPTION 'Enter a positive purchase Rate.'; END IF;
   INSERT INTO public.purchase_order_source_claims(po_id,source_type,stock_need_id,inventory_item_id,quantity,actor_id)
    VALUES(po.id,'Stock Replenishment',sn.id,sn.item_id,v_expected,p_actor);
   UPDATE public.min_max_stock_needs SET status='Linked',updated_at=now() WHERE id=sn.id;
 END IF;
 -- Same transaction: if this status update fails, all claims roll back too.
 UPDATE public.purchase_orders SET status='Released',released_at=now(),released_by=p_actor,updated_by=p_actor
   WHERE id=po.id AND status IN ('Draft','Planned');
 RETURN jsonb_build_object('id',po.id,'po_number',po.po_number,'status','Released');
END $$;
