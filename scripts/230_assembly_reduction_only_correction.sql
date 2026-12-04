-- 230: Reduction-only correction for existing sourced one-unit Assembly issues.
-- Apply AFTER 216 and 229 (and consolidated 227/228). TEST DATABASE ONLY.
-- Replaces only the correction RPC, preserving original issue history.
BEGIN;
CREATE OR REPLACE FUNCTION public.correct_oc_assembly_source_issue(
 p_source_issue_id uuid,p_sources jsonb,p_reason text,p_request_key uuid,p_actor uuid,p_expected_version integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
 original public.oc_assembly_source_issues%ROWTYPE;
 asm public.assembly_orders%ROWTYPE;
 itm public.inventory_items%ROWTYPE;
 conf public.oc_bom_line_confirmations%ROWTYPE;
 unit public.oc_bom_unit_assemblies%ROWTYPE;
 old_sources jsonb; new_sources jsonb;
 old_qty numeric:=0; new_qty numeric:=0; other_unit_qty numeric:=0; unit_required numeric;
 line jsonb; r record; res public.oc_component_source_reservations%ROWTYPE;
 balance numeric; old_part numeric; new_part numeric; existing_total numeric;
 request_exists boolean;
BEGIN
 IF p_actor IS NULL OR p_request_key IS NULL OR p_expected_version IS NULL THEN RAISE EXCEPTION 'Authenticated correction with a unique request key and current version required.'; END IF;
 IF nullif(trim(coalesce(p_reason,'')),'') IS NULL THEN RAISE EXCEPTION 'Reason is required for Issue correction.'; END IF;
 IF p_sources IS NULL OR jsonb_typeof(p_sources)<>'array' THEN RAISE EXCEPTION 'Choose corrected actual sources; an empty list means zero handed over.'; END IF;
 IF EXISTS(SELECT 1 FROM public.oc_assembly_issue_corrections WHERE request_key=p_request_key) THEN
   RETURN jsonb_build_object('already_posted',true,'request_key',p_request_key);
 END IF;
 SELECT * INTO original FROM public.oc_assembly_source_issues WHERE id=p_source_issue_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Original source-verified Assembly issue does not exist.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext(original.assembly_order_id::text));
 -- Recheck after acquiring unit lock, not against the browser's stale view.
 SELECT * INTO original FROM public.oc_assembly_source_issues WHERE id=p_source_issue_id FOR UPDATE;
 IF original.correction_version<>p_expected_version THEN RAISE EXCEPTION 'Issue was changed by another user. Refresh its history before correcting.'; END IF;
 SELECT * INTO asm FROM public.assembly_orders WHERE id=original.assembly_order_id FOR UPDATE;
 IF NOT FOUND OR asm.status IN ('Completed','Cancelled','Canceled','Rejected') THEN RAISE EXCEPTION 'A completed/cancelled unit cannot be corrected.'; END IF;
 SELECT * INTO unit FROM public.oc_bom_unit_assemblies WHERE assembly_order_id=asm.id;
 IF NOT FOUND OR unit.confirmation_id<>original.confirmation_id THEN RAISE EXCEPTION 'This issue has no matching saved one-unit OC source.'; END IF;
 SELECT * INTO itm FROM public.inventory_items WHERE id=original.inventory_item_id FOR UPDATE;
 SELECT * INTO conf FROM public.oc_bom_line_confirmations WHERE id=original.confirmation_id;
 SELECT value INTO line FROM jsonb_array_elements(conf.component_snapshot) x(value)
  WHERE coalesce(value->>'pos_no',value->>'line_no',value->>'bom_line_no')=original.bom_line_no;
 IF line IS NULL OR (line->>'item_id')::uuid<>itm.id THEN RAISE EXCEPTION 'Saved BOM row no longer matches source issue.'; END IF;
 IF lower(trim(coalesce(line->>'uom','')))<>lower(trim(coalesce((SELECT abbreviation FROM public.inventory_uoms WHERE id=itm.uom_id),''))) THEN
   RAISE EXCEPTION 'BOM/Item UOM mismatch; correction cannot post.';
 END IF;
 unit_required:=(line->>'qty')::numeric;
 SELECT coalesce(jsonb_agg(jsonb_build_object('reservation_id',e.reservation_id,'qty',e.quantity) ORDER BY e.reservation_id),'[]'::jsonb),coalesce(sum(e.quantity),0)
 INTO old_sources,old_qty FROM public.oc_assembly_effective_sources e WHERE e.source_issue_id=original.id;
 SELECT coalesce(sum(e.quantity),0) INTO other_unit_qty FROM public.oc_assembly_effective_sources e
 JOIN public.oc_assembly_source_issues s ON s.id=e.source_issue_id
 WHERE s.assembly_order_id=asm.id AND s.inventory_item_id=itm.id AND s.id<>original.id;
 SELECT count(*) INTO existing_total FROM jsonb_array_elements(p_sources);
 IF existing_total<>(SELECT count(DISTINCT value->>'reservation_id') FROM jsonb_array_elements(p_sources) x(value)) THEN
  RAISE EXCEPTION 'One quantity per corrected reserved stock source is allowed.';
 END IF;
 -- Reduction only: returned material goes back to the SAME original stock sources.
 -- A new source or increased amount is never a correction; use Issue to Assembly later.
 IF EXISTS (
   SELECT 1 FROM jsonb_array_elements(p_sources) x(value)
   LEFT JOIN public.oc_assembly_effective_sources e
     ON e.source_issue_id=original.id AND e.reservation_id=(value->>'reservation_id')::uuid
   WHERE e.reservation_id IS NULL OR (value->>'qty')::numeric>e.quantity
      OR (value->>'qty')::numeric<0
 ) THEN RAISE EXCEPTION 'Correction is reduction-only against the original issue source. Use a new Issue to Assembly for further handover.'; END IF;
 SELECT coalesce(sum((value->>'qty')::numeric),0) INTO new_qty FROM jsonb_array_elements(p_sources) x(value);
 IF new_qty>=old_qty THEN RAISE EXCEPTION 'Correction must reduce the original effective issued quantity.'; END IF;
 IF new_qty<0 OR new_qty<>round(new_qty,3) OR other_unit_qty+new_qty>unit_required THEN
   RAISE EXCEPTION 'Corrected issue exceeds the one-unit component requirement or UOM precision.';
 END IF;
 -- Lock every affected reservation in stable order to serialize source swaps safely.
 FOR r IN SELECT id FROM public.oc_component_source_reservations
     WHERE id IN (SELECT reservation_id FROM public.oc_assembly_effective_sources e WHERE e.source_issue_id=original.id)
        OR id IN (SELECT (value->>'reservation_id')::uuid FROM jsonb_array_elements(p_sources) x(value))
     ORDER BY id FOR UPDATE
 LOOP
   SELECT * INTO res FROM public.oc_component_source_reservations WHERE id=r.id;
   IF res.confirmation_id<>original.confirmation_id OR res.bom_line_no<>original.bom_line_no OR res.inventory_item_id<>itm.id THEN
     RAISE EXCEPTION 'A selected stock source belongs to a different OC/BOM component.';
   END IF;
   SELECT coalesce(sum(e.quantity),0) INTO old_part FROM public.oc_assembly_effective_sources e
     WHERE e.source_issue_id=original.id AND e.reservation_id=res.id;
   SELECT coalesce(sum((value->>'qty')::numeric),0) INTO new_part FROM jsonb_array_elements(p_sources) x(value)
     WHERE (value->>'reservation_id')::uuid=res.id;
   IF new_part<0 OR new_part<>round(new_part,3) OR res.issued_qty-old_part+new_part<0
      OR res.issued_qty-old_part+new_part>res.reserved_qty THEN
       RAISE EXCEPTION 'Insufficient unused reservation for selected stock source.';
   END IF;
   SELECT b.eff_current_qty - coalesce((SELECT sum(x.issued_qty) FROM public.oc_component_source_reservations x
     WHERE x.stock_source_id=res.stock_source_id),0) +old_part-new_part
   INTO balance FROM public.inventory_stock_source_balances b WHERE b.id=res.stock_source_id;
   IF balance IS NULL OR balance<0 THEN RAISE EXCEPTION 'Selected receipt source cannot cover corrected issue; stock has changed.'; END IF;
   UPDATE public.oc_component_source_reservations SET issued_qty=issued_qty-old_part+new_part WHERE id=res.id;
 END LOOP;
 IF (SELECT count(*) FROM jsonb_array_elements(p_sources))<>(SELECT count(*) FROM jsonb_array_elements(p_sources) x(value)
    JOIN public.oc_component_source_reservations rr ON rr.id=(value->>'reservation_id')::uuid) THEN
    RAISE EXCEPTION 'A corrected stock source was not found.';
 END IF;
 IF itm.current_stock+old_qty-new_qty<0 OR itm.reserved_stock+old_qty-new_qty<0 THEN
   RAISE EXCEPTION 'Corrected issue is inconsistent with Item stock balances.';
 END IF;
 DELETE FROM public.oc_assembly_effective_sources e WHERE e.source_issue_id=original.id;
 INSERT INTO public.oc_assembly_effective_sources(source_issue_id,reservation_id,quantity)
 SELECT original.id,(value->>'reservation_id')::uuid,(value->>'qty')::numeric FROM jsonb_array_elements(p_sources) x(value)
 WHERE (value->>'qty')::numeric>0;
 UPDATE public.inventory_items SET current_stock=current_stock+old_qty-new_qty,
   reserved_stock=reserved_stock+old_qty-new_qty,
   available_stock=itm.current_stock-itm.reserved_stock WHERE id=itm.id;
 UPDATE public.oc_assembly_source_issues SET correction_version=correction_version+1 WHERE id=original.id;
 SELECT coalesce(jsonb_agg(jsonb_build_object('reservation_id',e.reservation_id,'qty',e.quantity) ORDER BY e.reservation_id),'[]'::jsonb)
 INTO new_sources FROM public.oc_assembly_effective_sources e WHERE e.source_issue_id=original.id;
 INSERT INTO public.oc_assembly_issue_corrections(request_key,source_issue_id,previous_version,old_sources,new_sources,
   reason,actor_id,current_stock_delta,reserved_stock_delta)
 VALUES(p_request_key,original.id,p_expected_version,old_sources,new_sources,trim(p_reason),p_actor,old_qty-new_qty,old_qty-new_qty);
 INSERT INTO public.oc_assembly_stock_events(inventory_item_id,event_type,confirmation_id,bom_line_no,assembly_order_id,source_issue_id,
   current_delta,reserved_delta,available_delta,source_details,actor_id)
 VALUES(itm.id,'Correct Assembly Issue',original.confirmation_id,original.bom_line_no,original.assembly_order_id,original.id,
   old_qty-new_qty,old_qty-new_qty,0,jsonb_build_object('old',old_sources,'new',new_sources,'reason',trim(p_reason)),p_actor);
 RETURN jsonb_build_object('already_posted',false,'original_issue_id',original.id,'old_quantity',old_qty,'new_quantity',new_qty,
 'version',p_expected_version+1);
END $$;
REVOKE ALL ON FUNCTION public.correct_oc_assembly_source_issue(uuid,jsonb,text,uuid,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.correct_oc_assembly_source_issue(uuid,jsonb,text,uuid,uuid,integer) TO service_role;
COMMIT;
