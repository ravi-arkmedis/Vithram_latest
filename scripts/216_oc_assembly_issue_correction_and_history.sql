-- 216 — Audited source/quantity corrections for confirmed OC one-unit Assembly issues.
-- Depends on 214 and 215. TEST database only; no fake stock or missing heat allocation.
-- Original material issue records remain immutable; current effective allocations and append-only corrections
-- provide the separate accounting view. Only explicit source-linked reservation changes move Item stock.
CREATE TABLE IF NOT EXISTS public.oc_assembly_effective_sources (
 source_issue_id uuid NOT NULL REFERENCES public.oc_assembly_source_issues(id) ON DELETE RESTRICT,
 reservation_id uuid NOT NULL REFERENCES public.oc_component_source_reservations(id) ON DELETE RESTRICT,
 quantity numeric(18,3) NOT NULL CHECK(quantity>0),
 PRIMARY KEY(source_issue_id,reservation_id)
);
CREATE TABLE IF NOT EXISTS public.oc_assembly_issue_corrections (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_key uuid NOT NULL UNIQUE,
 source_issue_id uuid NOT NULL REFERENCES public.oc_assembly_source_issues(id) ON DELETE RESTRICT,
 previous_version integer NOT NULL, old_sources jsonb NOT NULL, new_sources jsonb NOT NULL,
 reason text NOT NULL CHECK(length(trim(reason))>0), actor_id uuid NOT NULL,
 current_stock_delta numeric(18,3) NOT NULL, reserved_stock_delta numeric(18,3) NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(source_issue_id,previous_version)
);
CREATE TABLE IF NOT EXISTS public.oc_assembly_stock_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), inventory_item_id uuid NOT NULL REFERENCES public.inventory_items(id),
 event_type text NOT NULL CHECK(event_type IN ('Reserve Stock','Issue to Assembly','Correct Assembly Issue')),
 confirmation_id uuid NOT NULL REFERENCES public.oc_bom_line_confirmations(id),
 bom_line_no text NOT NULL, assembly_order_id uuid REFERENCES public.assembly_orders(id),
 source_issue_id uuid REFERENCES public.oc_assembly_source_issues(id),
 current_delta numeric(18,3) NOT NULL DEFAULT 0, reserved_delta numeric(18,3) NOT NULL DEFAULT 0,
 available_delta numeric(18,3) NOT NULL DEFAULT 0,
 source_details jsonb NOT NULL DEFAULT '[]'::jsonb,
 actor_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.oc_assembly_source_issues ADD COLUMN IF NOT EXISTS correction_version integer NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_oc_assembly_stock_events_item ON public.oc_assembly_stock_events(inventory_item_id,created_at);
ALTER TABLE public.oc_assembly_effective_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.oc_assembly_issue_corrections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.oc_assembly_stock_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS oc_assembly_effective_sources_read ON public.oc_assembly_effective_sources;
CREATE POLICY oc_assembly_effective_sources_read ON public.oc_assembly_effective_sources FOR SELECT TO authenticated USING(true);
DROP POLICY IF EXISTS oc_assembly_issue_corrections_read ON public.oc_assembly_issue_corrections;
CREATE POLICY oc_assembly_issue_corrections_read ON public.oc_assembly_issue_corrections FOR SELECT TO authenticated USING(true);
DROP POLICY IF EXISTS oc_assembly_stock_events_read ON public.oc_assembly_stock_events;
CREATE POLICY oc_assembly_stock_events_read ON public.oc_assembly_stock_events FOR SELECT TO authenticated USING(true);
INSERT INTO public.oc_assembly_effective_sources(source_issue_id,reservation_id,quantity)
 SELECT id,reservation_id,quantity FROM public.oc_assembly_source_issues ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION public.capture_oc_assembly_issue_source()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 INSERT INTO public.oc_assembly_effective_sources(source_issue_id,reservation_id,quantity)
 VALUES(NEW.id,NEW.reservation_id,NEW.quantity);
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_oc_assembly_issue_source ON public.oc_assembly_source_issues;
CREATE TRIGGER trg_oc_assembly_issue_source AFTER INSERT ON public.oc_assembly_source_issues
 FOR EACH ROW EXECUTE FUNCTION public.capture_oc_assembly_issue_source();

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
 SELECT coalesce(jsonb_agg(jsonb_build_object('reservation_id',reservation_id,'qty',quantity) ORDER BY reservation_id),'[]'::jsonb),coalesce(sum(quantity),0)
 INTO old_sources,old_qty FROM public.oc_assembly_effective_sources WHERE source_issue_id=original.id;
 SELECT coalesce(sum(quantity),0) INTO other_unit_qty FROM public.oc_assembly_effective_sources e
 JOIN public.oc_assembly_source_issues s ON s.id=e.source_issue_id
 WHERE s.assembly_order_id=asm.id AND s.inventory_item_id=itm.id AND s.id<>original.id;
 SELECT count(*) INTO existing_total FROM jsonb_array_elements(p_sources);
 IF existing_total<>(SELECT count(DISTINCT value->>'reservation_id') FROM jsonb_array_elements(p_sources) x(value)) THEN
  RAISE EXCEPTION 'One quantity per corrected reserved stock source is allowed.';
 END IF;
 SELECT coalesce(sum((value->>'qty')::numeric),0) INTO new_qty FROM jsonb_array_elements(p_sources) x(value);
 IF new_qty<0 OR new_qty<>round(new_qty,3) OR other_unit_qty+new_qty>unit_required THEN
   RAISE EXCEPTION 'Corrected issue exceeds the one-unit component requirement or UOM precision.';
 END IF;
 -- Lock every affected reservation in stable order to serialize source swaps safely.
 FOR r IN SELECT id FROM public.oc_component_source_reservations
     WHERE id IN (SELECT reservation_id FROM public.oc_assembly_effective_sources WHERE source_issue_id=original.id)
        OR id IN (SELECT (value->>'reservation_id')::uuid FROM jsonb_array_elements(p_sources) x(value))
     ORDER BY id FOR UPDATE
 LOOP
   SELECT * INTO res FROM public.oc_component_source_reservations WHERE id=r.id;
   IF res.confirmation_id<>original.confirmation_id OR res.bom_line_no<>original.bom_line_no OR res.inventory_item_id<>itm.id THEN
     RAISE EXCEPTION 'A selected stock source belongs to a different OC/BOM component.';
   END IF;
   SELECT coalesce(sum(quantity),0) INTO old_part FROM public.oc_assembly_effective_sources
     WHERE source_issue_id=original.id AND reservation_id=res.id;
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
 DELETE FROM public.oc_assembly_effective_sources WHERE source_issue_id=original.id;
 INSERT INTO public.oc_assembly_effective_sources(source_issue_id,reservation_id,quantity)
 SELECT original.id,(value->>'reservation_id')::uuid,(value->>'qty')::numeric FROM jsonb_array_elements(p_sources) x(value)
 WHERE (value->>'qty')::numeric>0;
 UPDATE public.inventory_items SET current_stock=current_stock+old_qty-new_qty,
   reserved_stock=reserved_stock+old_qty-new_qty,
   available_stock=current_stock-reserved_stock WHERE id=itm.id;
 UPDATE public.oc_assembly_source_issues SET correction_version=correction_version+1 WHERE id=original.id;
 SELECT coalesce(jsonb_agg(jsonb_build_object('reservation_id',reservation_id,'qty',quantity) ORDER BY reservation_id),'[]'::jsonb)
 INTO new_sources FROM public.oc_assembly_effective_sources WHERE source_issue_id=original.id;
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

-- Replace 214 issue/reserve functions with versions that audit net Item stock effects and use effective source issues.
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
 INSERT INTO public.oc_assembly_stock_events(inventory_item_id,event_type,confirmation_id,bom_line_no,
 current_delta,reserved_delta,available_delta,source_details,actor_id)
 VALUES(itm.id,'Reserve Stock',c.id,p_bom_line_no,0,p_qty,-p_qty,
 jsonb_build_array(jsonb_build_object('reservation_id',saved.id,'stock_source_id',src.id,'qty',p_qty)),p_actor);
 RETURN jsonb_build_object('reservation_id',saved.id,'quantity',saved.reserved_qty,'already_reserved',false);
END $$;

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
 SELECT coalesce(sum(x.quantity),0) INTO existing_total
 FROM public.oc_assembly_effective_sources x JOIN public.oc_assembly_source_issues s ON s.id=x.source_issue_id
 WHERE s.assembly_order_id=p_assembly_order_id AND s.inventory_item_id=itm.id;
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
 INSERT INTO public.oc_assembly_stock_events(inventory_item_id,event_type,confirmation_id,bom_line_no,assembly_order_id,
 current_delta,reserved_delta,available_delta,source_details,actor_id)
 VALUES(itm.id,'Issue to Assembly',c.id,p_bom_line_no,asm.id,-requested_total,-requested_total,0,p_allocations,p_actor);
 RETURN jsonb_build_object('already_posted',false,'quantity',requested_total,'assembly_order_id',asm.id);
END $$;

CREATE OR REPLACE FUNCTION public.complete_confirmed_unit_assembly(
 p_assembly_order_id uuid,p_user_id uuid
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 v_unit public.oc_bom_unit_assemblies%ROWTYPE;
 v_conf public.oc_bom_line_confirmations%ROWTYPE;
 v_asm public.assembly_orders%ROWTYPE;
 v_row jsonb;
 v_code text;
 v_required numeric;
 v_issued numeric;
 v_item_type text;
 v_item_id uuid;
BEGIN
 -- The API must pass the currently authenticated user's ID. Never operate on legacy units.
 IF p_user_id IS NULL THEN RAISE EXCEPTION 'Authenticated user required.'; END IF;
 SELECT * INTO v_unit FROM public.oc_bom_unit_assemblies
  WHERE assembly_order_id=p_assembly_order_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'This is not a confirmed OC-linked one-unit Assembly Order.'; END IF;
 SELECT * INTO v_conf FROM public.oc_bom_line_confirmations WHERE id=v_unit.confirmation_id FOR SHARE;
 SELECT * INTO v_asm FROM public.assembly_orders WHERE id=p_assembly_order_id FOR UPDATE;
 IF v_asm.status='Completed' THEN RETURN true; END IF;
 IF v_asm.status IN ('Cancelled','Canceled','Rejected') THEN RAISE EXCEPTION 'This unit cannot be completed.'; END IF;
 FOR v_row IN SELECT value FROM jsonb_array_elements(v_conf.component_snapshot)
 LOOP
   v_item_id := (v_row->>'item_id')::uuid;
   SELECT i.item_code,coalesce(lower(t.name),'') INTO v_code,v_item_type
     FROM public.inventory_items i LEFT JOIN public.inventory_item_types t ON t.id=i.item_type_id WHERE i.id=v_item_id;
   IF v_code IS NULL THEN RAISE EXCEPTION 'Cannot complete: a saved component has no Inventory identity.'; END IF;
   IF v_item_type='packing material' THEN CONTINUE; END IF;
   v_required := (v_row->>'qty')::numeric;
   SELECT coalesce(sum(e.quantity),0) INTO v_issued FROM public.oc_assembly_effective_sources e
     JOIN public.oc_assembly_source_issues si ON si.id=e.source_issue_id
     WHERE si.assembly_order_id=p_assembly_order_id AND si.inventory_item_id=v_item_id;
   IF v_required<=0 OR abs(v_issued-v_required)>0.000001 THEN
     RAISE EXCEPTION 'Cannot complete: % requires %, source-verified issued quantity is %, remaining %.',
       v_code,v_required,v_issued,greatest(0,v_required-v_issued);
   END IF;
 END LOOP;
 UPDATE public.assembly_orders SET status='Completed',completed_qty=1,
  oc_unit_completed_by=p_user_id,oc_unit_completed_at=now(),updated_by=p_user_id,updated_at=now()
 WHERE id=p_assembly_order_id;
 RETURN true;
END $$;

