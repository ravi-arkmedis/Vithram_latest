-- Vithram 229: Customer Shortage UAT, apply AFTER 226 and 227+228 on backed-up TEST Supabase only.
-- No historical stock or reservation rows are backfilled or rewritten.
-- 1. Atomic multi-source reservation using existing per-source locks and validations.
BEGIN;
CREATE OR REPLACE FUNCTION public.reserve_oc_component_sources_batch(
 p_confirmation_id uuid, p_bom_line_no text, p_allocations jsonb, p_actor uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE a record; v_results jsonb:='[]'::jsonb; n integer; v_count integer;
BEGIN
 IF p_actor IS NULL OR p_confirmation_id IS NULL OR nullif(btrim(p_bom_line_no),'') IS NULL
    OR p_allocations IS NULL OR jsonb_typeof(p_allocations)<>'array' OR jsonb_array_length(p_allocations)=0 THEN
   RAISE EXCEPTION 'An exact confirmed BOM component and posted source allocations are required.';
 END IF;
 SELECT count(*),count(DISTINCT (value->>'stock_source_id')) INTO n,v_count
 FROM jsonb_array_elements(p_allocations) e(value);
 IF n<>v_count THEN RAISE EXCEPTION 'A posted stock source can appear only once in a reservation.'; END IF;
 -- Stable source lock order; any failure rolls back every source reservation.
 FOR a IN SELECT (value->>'stock_source_id')::uuid AS source_id,
                 (value->>'qty')::numeric AS qty
          FROM jsonb_array_elements(p_allocations) e(value)
          ORDER BY (value->>'stock_source_id')::uuid
 LOOP
   IF a.source_id IS NULL OR a.qty IS NULL OR a.qty<=0 OR round(a.qty,3)<>a.qty THEN
      RAISE EXCEPTION 'Invalid posted source or reservation quantity.';
   END IF;
   v_results := v_results || jsonb_build_array(public.reserve_oc_component_source(
       p_confirmation_id,p_bom_line_no,a.source_id,a.qty,p_actor));
 END LOOP;
 RETURN jsonb_build_object('reservations',v_results,'saved',n);
END $$;
REVOKE ALL ON FUNCTION public.reserve_oc_component_sources_batch(uuid,text,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reserve_oc_component_sources_batch(uuid,text,jsonb,uuid) TO service_role;

-- 2. When an exact Customer Shortage PO GRN source is actually posted into Stores,
-- reserve its new free stock for that same shortage's confirmed OC component.
-- This fires after a real source INSERT inside the existing Receive into Stock transaction.
-- Rollback of the reservation rejects the whole posting; QC-only actions cannot fire this trigger.
CREATE OR REPLACE FUNCTION public.auto_reserve_customer_shortage_grn_source()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_claim record; v_need public.oc_customer_shortage_needs%ROWTYPE;
        v_conf public.oc_bom_line_confirmations%ROWTYPE;
        v_part jsonb; v_matches integer; v_required numeric; v_covered numeric;
        v_qty numeric; v_grn public.grn%ROWTYPE;
BEGIN
 IF NEW.grn_line_item_id IS NULL OR NEW.grn_id IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO v_grn FROM public.grn WHERE id=NEW.grn_id;
 IF NOT FOUND OR v_grn.source_type<>'PO' THEN RETURN NEW; END IF;
 SELECT cl.id,cl.shortage_need_id,cl.inventory_item_id,cl.po_id,cl.status
   INTO v_claim
 FROM public.grn_line_items li
 JOIN public.purchase_order_source_claims cl ON cl.id=li.po_source_claim_id
 WHERE li.id=NEW.grn_line_item_id AND li.grn_id=NEW.grn_id;
 IF NOT FOUND THEN RETURN NEW; END IF; -- non-customer-shortage or unrelated PO is untouched
 IF v_claim.shortage_need_id IS NULL THEN RETURN NEW; END IF;
 IF v_claim.po_id<>v_grn.source_id OR v_claim.inventory_item_id<>NEW.inventory_item_id THEN
   RAISE EXCEPTION 'GRN source does not match its exact Customer Shortage PO claim; stock was not posted.';
 END IF;
 IF v_claim.status<>'Released' THEN
   RAISE EXCEPTION 'Customer Shortage source claim is no longer released; no receipt posted.';
 END IF;
 SELECT * INTO v_need FROM public.oc_customer_shortage_needs WHERE id=v_claim.shortage_need_id;
 IF NOT FOUND OR v_need.inventory_item_id<>NEW.inventory_item_id OR v_need.planning_confirmed IS NOT TRUE THEN
   RAISE EXCEPTION 'Customer Shortage linked to receipt is missing or inconsistent; no receipt posted.';
 END IF;
 SELECT * INTO v_conf FROM public.oc_bom_line_confirmations WHERE id=v_need.confirmation_id FOR UPDATE;
 IF NOT FOUND OR v_conf.order_id<>v_need.order_id THEN
   RAISE EXCEPTION 'Saved BOM confirmation for purchased shortage could not be resolved.';
 END IF;
 SELECT count(*),(jsonb_agg(value)->0) INTO v_matches,v_part
 FROM jsonb_array_elements(v_conf.component_snapshot) x(value)
 WHERE coalesce(value->>'pos_no',value->>'line_no',value->>'bom_line_no','')=v_need.bom_line_no;
 IF v_matches<>1 OR (v_part->>'item_id')::uuid<>NEW.inventory_item_id THEN
   RAISE EXCEPTION 'Posted GRN does not match the exact saved OC Product Line and BOM Line.';
 END IF;
 v_required:=(v_part->>'qty')::numeric*v_conf.order_qty;
 SELECT coalesce(sum(reserved_qty),0) INTO v_covered FROM public.oc_component_source_reservations
 WHERE confirmation_id=v_conf.id AND bom_line_no=v_need.bom_line_no;
 v_qty:=least(NEW.posted_qty,greatest(0,v_required-v_covered));
 IF v_qty>0 THEN
   PERFORM public.reserve_oc_component_source(v_conf.id,v_need.bom_line_no,NEW.id,v_qty,NEW.posted_by);
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_auto_reserve_customer_shortage_grn_source ON public.inventory_stock_sources;
CREATE TRIGGER trg_auto_reserve_customer_shortage_grn_source
 AFTER INSERT ON public.inventory_stock_sources
 FOR EACH ROW EXECUTE FUNCTION public.auto_reserve_customer_shortage_grn_source();
COMMIT;
