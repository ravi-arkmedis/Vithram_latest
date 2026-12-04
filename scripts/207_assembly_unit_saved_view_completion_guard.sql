-- 207 — OC-linked, one-unit assembly view and safe completion boundary.
-- Install AFTER 204, 205, 206. No legacy rows are modified or migrated.
-- Source-verified issue quantities require a future OC-reserved Issue-to-Assembly integration.
-- All legacy/unsupported issue rows default unverified; they cannot close a new unit.
ALTER TABLE public.assembly_material_issues
 ADD COLUMN IF NOT EXISTS oc_unit_source_verified boolean NOT NULL DEFAULT false;
ALTER TABLE public.assembly_orders
 ADD COLUMN IF NOT EXISTS oc_unit_completed_by uuid;
ALTER TABLE public.assembly_orders
 ADD COLUMN IF NOT EXISTS oc_unit_completed_at timestamptz;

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
   SELECT coalesce(sum(greatest(0,coalesce(issued_qty,0)-coalesce(returned_qty,0))),0)
     INTO v_issued FROM public.assembly_material_issues
     WHERE assembly_order_id=p_assembly_order_id AND upper(component_code)=upper(v_code)
       AND oc_unit_source_verified=true;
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
REVOKE ALL ON FUNCTION public.complete_confirmed_unit_assembly(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_confirmed_unit_assembly(uuid,uuid) TO service_role;
