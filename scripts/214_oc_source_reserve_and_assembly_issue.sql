-- 214: source-aware OC reservation and atomic one-unit assembly issue.
-- After 208 and 213; relies on source balances from 200. TEST DATABASE ONLY.
-- Does not create a second Inventory balance; inventory_items is authoritative.
CREATE TABLE IF NOT EXISTS public.oc_assembly_source_issues (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_key uuid NOT NULL UNIQUE,
 reservation_id uuid NOT NULL REFERENCES public.oc_component_source_reservations(id),
 assembly_order_id uuid NOT NULL REFERENCES public.assembly_orders(id),
 issue_record_id uuid NOT NULL UNIQUE REFERENCES public.assembly_material_issues(id),
 confirmation_id uuid NOT NULL REFERENCES public.oc_bom_line_confirmations(id),
 bom_line_no text NOT NULL,
 inventory_item_id uuid NOT NULL REFERENCES public.inventory_items(id),
 stock_source_id uuid NOT NULL REFERENCES public.inventory_stock_sources(id),
 quantity numeric(18,3) NOT NULL CHECK(quantity>0),
 actor_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_oc_assembly_source_issues_unit ON public.oc_assembly_source_issues(assembly_order_id);
ALTER TABLE public.oc_assembly_source_issues ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS oc_assembly_source_issues_read ON public.oc_assembly_source_issues;
CREATE POLICY oc_assembly_source_issues_read ON public.oc_assembly_source_issues FOR SELECT TO authenticated USING(true);

CREATE OR REPLACE FUNCTION public.reserve_oc_component_source(
 p_confirmation_id uuid,p_bom_line_no text,p_stock_source_id uuid,p_qty numeric,p_actor uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 c public.oc_bom_line_confirmations%ROWTYPE;
 src public.inventory_stock_sources%ROWTYPE;
 itm public.inventory_items%ROWTYPE;
 part jsonb;
 matched int;
 required numeric;
 already_total numeric;
 free_source numeric;
 old public.oc_component_source_reservations%ROWTYPE;
 saved public.oc_component_source_reservations%ROWTYPE;
BEGIN
 IF p_actor IS NULL OR p_qty IS NULL OR p_qty<=0 OR p_qty<>round(p_qty,3) THEN
   RAISE EXCEPTION 'Signed-in user and positive UOM-precision quantity are required.';
 END IF;
 -- Consistent lock order for concurrent reservations against this same source.
 SELECT * INTO src FROM public.inventory_stock_sources WHERE id=p_stock_source_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Use an actual posted receipt/heat source, not unposted supply.'; END IF;
 SELECT * INTO itm FROM public.inventory_items WHERE id=src.inventory_item_id FOR UPDATE;
 IF NOT FOUND OR lower(coalesce(itm.status,''))<>'active' THEN RAISE EXCEPTION 'Inventory Item unavailable.'; END IF;
 SELECT * INTO c FROM public.oc_bom_line_confirmations WHERE id=p_confirmation_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Confirm this OC Product line BOM first.'; END IF;
 SELECT count(*),(jsonb_agg(value)->0) INTO matched,part
 FROM jsonb_array_elements(c.component_snapshot) x(value)
 WHERE coalesce(value->>'pos_no',value->>'line_no',value->>'bom_line_no','')=p_bom_line_no;
 IF matched<>1 OR (part->>'item_id')::uuid<>itm.id THEN
   RAISE EXCEPTION 'Stock source does not match the exact confirmed BOM component.';
 END IF;
 IF (SELECT coalesce(lower(t.name),'') FROM public.inventory_item_types t WHERE t.id=itm.item_type_id)='packing material' THEN
   RAISE EXCEPTION 'Packing Material cannot be reserved for unit assembly; use its separate planning route.';
 END IF;
 IF lower(btrim(coalesce(part->>'uom','')))<>
    lower(btrim(coalesce((SELECT abbreviation FROM public.inventory_uoms WHERE id=itm.uom_id),''))) THEN
   RAISE EXCEPTION 'BOM and Inventory UOM must agree before reservation.';
 END IF;
 IF lower(btrim(coalesce(src.uom,'')))<>
    lower(btrim(coalesce((SELECT abbreviation FROM public.inventory_uoms WHERE id=itm.uom_id),''))) THEN
   RAISE EXCEPTION 'Source UOM does not agree with the Inventory Item.';
 END IF;
 SELECT * INTO old FROM public.oc_component_source_reservations WHERE confirmation_id=c.id AND bom_line_no=p_bom_line_no AND stock_source_id=src.id;
 IF FOUND THEN
   IF old.reserved_qty=p_qty THEN RETURN jsonb_build_object('already_reserved',true,'reservation_id',old.id,'quantity',old.reserved_qty); END IF;
   RAISE EXCEPTION 'A reservation already exists at this source for this OC component; do not overwrite an existing allocation.';
 END IF;
 required:=(part->>'qty')::numeric*c.order_qty;
 SELECT coalesce(sum(reserved_qty),0) INTO already_total FROM public.oc_component_source_reservations
 WHERE confirmation_id=c.id AND bom_line_no=p_bom_line_no;
 IF required<=0 OR already_total+p_qty>required THEN RAISE EXCEPTION 'Reservation exceeds this OC BOM component requirement.'; END IF;
 -- The existing balance view already accounts for Stores WO issues, JO sends and stock corrections.
 -- Subtract OC source allocations ONCE; they are not represented in the preexisting view.
 SELECT b.eff_available_qty - coalesce((SELECT sum(r.reserved_qty) FROM public.oc_component_source_reservations r WHERE r.stock_source_id=src.id),0)
 INTO free_source FROM public.inventory_stock_source_balances b WHERE b.id=src.id;
 IF free_source IS NULL OR free_source<p_qty OR itm.current_stock-itm.reserved_stock<p_qty THEN
   RAISE EXCEPTION 'Insufficient unreserved posted stock at this actual source.';
 END IF;
 INSERT INTO public.oc_component_source_reservations(confirmation_id,bom_line_no,inventory_item_id,stock_source_id,reserved_qty,created_by)
 VALUES(c.id,p_bom_line_no,itm.id,src.id,p_qty,p_actor) RETURNING * INTO saved;
 UPDATE public.inventory_items SET reserved_stock=reserved_stock+p_qty,
 available_stock=current_stock-(reserved_stock+p_qty) WHERE id=itm.id;
 RETURN jsonb_build_object('reservation_id',saved.id,'quantity',saved.reserved_qty,'already_reserved',false);
END $$;
REVOKE ALL ON FUNCTION public.reserve_oc_component_source(uuid,text,uuid,numeric,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reserve_oc_component_source(uuid,text,uuid,numeric,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.issue_oc_component_to_unit(
 p_assembly_order_id uuid,p_bom_line_no text,p_allocations jsonb,p_request_key uuid,p_actor uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 unit public.oc_bom_unit_assemblies%ROWTYPE;
 c public.oc_bom_line_confirmations%ROWTYPE;
 asm public.assembly_orders%ROWTYPE;
 part jsonb;
 matched int;
 itm public.inventory_items%ROWTYPE;
 rec record;
 reservation public.oc_component_source_reservations%ROWTYPE;
 required numeric;
 existing_total numeric;
 requested_total numeric:=0;
 issued_line uuid;
 previous public.oc_assembly_source_issues%ROWTYPE;
BEGIN
 IF p_actor IS NULL OR p_request_key IS NULL OR jsonb_typeof(p_allocations)<>'array' OR jsonb_array_length(p_allocations)=0 THEN
   RAISE EXCEPTION 'Signed-in user, request key and reserved source quantities required.';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtext(p_assembly_order_id::text));
 SELECT * INTO previous FROM public.oc_assembly_source_issues WHERE request_key=p_request_key;
 IF FOUND THEN RETURN jsonb_build_object('already_posted',true,'request_key',p_request_key); END IF;
 SELECT * INTO unit FROM public.oc_bom_unit_assemblies WHERE assembly_order_id=p_assembly_order_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'No matching saved one-unit Assembly Order.'; END IF;
 SELECT * INTO asm FROM public.assembly_orders WHERE id=p_assembly_order_id FOR UPDATE;
 IF asm.status IN ('Completed','Cancelled','Canceled','Rejected') THEN RAISE EXCEPTION 'This unit cannot receive more issues.'; END IF;
 SELECT * INTO c FROM public.oc_bom_line_confirmations WHERE id=unit.confirmation_id FOR SHARE;
 SELECT count(*),(jsonb_agg(value)->0) INTO matched,part
 FROM jsonb_array_elements(c.component_snapshot) x(value)
 WHERE coalesce(value->>'pos_no',value->>'line_no',value->>'bom_line_no','')=p_bom_line_no;
 IF matched<>1 THEN RAISE EXCEPTION 'BOM component not uniquely saved.'; END IF;
 SELECT * INTO itm FROM public.inventory_items WHERE id=(part->>'item_id')::uuid FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Inventory component missing.'; END IF;
 IF (SELECT coalesce(lower(t.name),'') FROM public.inventory_item_types t WHERE t.id=itm.item_type_id)='packing material' THEN
   RAISE EXCEPTION 'Packing Material is not issued to unit assembly.';
 END IF;
 IF lower(btrim(coalesce(part->>'uom','')))<>
   lower(btrim(coalesce((SELECT abbreviation FROM public.inventory_uoms WHERE id=itm.uom_id),''))) THEN
   RAISE EXCEPTION 'BOM and Inventory UOM mismatch.';
 END IF;
 required:=(part->>'qty')::numeric;
 SELECT coalesce(sum(greatest(0,issued_qty-returned_qty)),0) INTO existing_total
 FROM public.assembly_material_issues WHERE assembly_order_id=p_assembly_order_id AND upper(component_code)=upper(itm.item_code)
 AND oc_unit_source_verified=true;
 FOR rec IN SELECT (value->>'reservation_id')::uuid reservation_id,(value->>'qty')::numeric qty
 FROM jsonb_array_elements(p_allocations) x(value) LOOP
   IF rec.qty IS NULL OR rec.qty<=0 OR rec.qty<>round(rec.qty,3) THEN RAISE EXCEPTION 'Invalid issue quantity.'; END IF;
   SELECT * INTO reservation FROM public.oc_component_source_reservations WHERE id=rec.reservation_id FOR UPDATE;
   IF NOT FOUND OR reservation.confirmation_id<>c.id OR reservation.bom_line_no<>p_bom_line_no
     OR reservation.inventory_item_id<>itm.id OR reservation.reserved_qty-reservation.issued_qty<rec.qty THEN
     RAISE EXCEPTION 'An issue source has no longer enough unused reservation for this exact OC component.';
   END IF;
   -- Current source-level stock after pre-existing WO/JO movements and earlier OC unit issues.
   -- A stock correction or another Stores transaction can invalidate an old reservation.
   IF (SELECT b.eff_current_qty - coalesce((SELECT sum(x.issued_qty)
          FROM public.oc_component_source_reservations x WHERE x.stock_source_id=reservation.stock_source_id),0)
       FROM public.inventory_stock_source_balances b WHERE b.id=reservation.stock_source_id) < rec.qty THEN
     RAISE EXCEPTION 'Reserved source no longer contains enough posted usable stock; reconcile Inventory before issuing.';
   END IF;
   requested_total:=requested_total+rec.qty;
 END LOOP;
 IF requested_total<=0 OR requested_total>required-existing_total THEN RAISE EXCEPTION 'Issue exceeds the selected unit remaining quantity.'; END IF;
 IF itm.current_stock<requested_total OR itm.reserved_stock<requested_total THEN RAISE EXCEPTION 'Inventory balances are insufficient; no issue posted.'; END IF;
 -- Disallow repeating the same reservation twice in one request.
 IF (SELECT count(*) FROM jsonb_array_elements(p_allocations)) <>
   (SELECT count(DISTINCT value->>'reservation_id') FROM jsonb_array_elements(p_allocations)) THEN
   RAISE EXCEPTION 'Select each reserved source at most once.';
 END IF;
 FOR rec IN SELECT (value->>'reservation_id')::uuid reservation_id,(value->>'qty')::numeric qty
 FROM jsonb_array_elements(p_allocations) x(value) LOOP
   SELECT * INTO reservation FROM public.oc_component_source_reservations WHERE id=rec.reservation_id FOR UPDATE;
   PERFORM set_config('vithram.oc_assembly_atomic_issue','allowed',true);
   INSERT INTO public.assembly_material_issues(assembly_order_id,asm_number,component_code,component_name,uom,required_qty,
   issued_qty,transaction_type,issued_by,created_by,oc_unit_source_verified,store_location,lot_number)
   SELECT asm.id,asm.asm_number,itm.item_code,itm.item_name,u.abbreviation,required,
     rec.qty,'Issue',p_actor,p_actor,true,s.store_location,s.heat_no
     FROM public.inventory_stock_sources s LEFT JOIN public.inventory_uoms u ON u.id=itm.uom_id WHERE s.id=reservation.stock_source_id
   RETURNING id INTO issued_line;
   UPDATE public.oc_component_source_reservations SET issued_qty=issued_qty+rec.qty WHERE id=reservation.id;
   INSERT INTO public.oc_assembly_source_issues(request_key,reservation_id,assembly_order_id,issue_record_id,
     confirmation_id,bom_line_no,inventory_item_id,stock_source_id,quantity,actor_id)
   VALUES(CASE WHEN rec.reservation_id=(p_allocations->0->>'reservation_id')::uuid THEN p_request_key ELSE gen_random_uuid() END,
      reservation.id,asm.id,issued_line,c.id,p_bom_line_no,itm.id,reservation.stock_source_id,rec.qty,p_actor);
 END LOOP;
 -- One physical handover: both Current and Reserved fall, Available stays unchanged.
 UPDATE public.inventory_items SET current_stock=current_stock-requested_total,
   reserved_stock=reserved_stock-requested_total,
   available_stock=current_stock-reserved_stock WHERE id=itm.id;
 RETURN jsonb_build_object('already_posted',false,'quantity',requested_total,'assembly_order_id',asm.id);
END $$;
REVOKE ALL ON FUNCTION public.issue_oc_component_to_unit(uuid,text,jsonb,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.issue_oc_component_to_unit(uuid,text,jsonb,uuid,uuid) TO service_role;

-- Protect the source-verified flag against ordinary application writes.
-- Legacy issue workflows are unaffected, but cannot impersonate an OC source issue.
CREATE OR REPLACE FUNCTION public.guard_oc_source_verified_assembly_issue()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF TG_OP='INSERT' AND coalesce(NEW.oc_unit_source_verified,false)
    AND coalesce(current_setting('vithram.oc_assembly_atomic_issue',true),'') <> 'allowed' THEN
   RAISE EXCEPTION 'OC source-verified issues must use the atomic Issue to Assembly transaction.';
 END IF;
 IF TG_OP='UPDATE' AND coalesce(OLD.oc_unit_source_verified,false) THEN
   RAISE EXCEPTION 'Saved OC source issue is immutable; use Correct Assembly Issue with audit history.';
 END IF;
 IF TG_OP='DELETE' AND coalesce(OLD.oc_unit_source_verified,false) THEN
   RAISE EXCEPTION 'Saved OC source issue is immutable; use an audited correction.';
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
DROP TRIGGER IF EXISTS trg_guard_oc_source_verified_issue ON public.assembly_material_issues;
CREATE TRIGGER trg_guard_oc_source_verified_issue BEFORE INSERT OR UPDATE OR DELETE
ON public.assembly_material_issues FOR EACH ROW EXECUTE FUNCTION public.guard_oc_source_verified_assembly_issue();
