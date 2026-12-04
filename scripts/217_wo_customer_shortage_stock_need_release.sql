-- 217: Source-linked Customer Shortage / Stock Order Work Orders.
-- Depends on 204-216. Apply in a backed-up test database.
-- Separate saved Draft from Released: only this function can claim a need.
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS customer_shortage_need_id uuid REFERENCES public.oc_customer_shortage_needs(id);
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS stock_need_id uuid REFERENCES public.min_max_stock_needs(id);
CREATE TABLE IF NOT EXISTS public.work_order_source_claims (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 wo_id uuid NOT NULL REFERENCES public.work_orders(id) ON DELETE RESTRICT,
 source_type text NOT NULL CHECK(source_type IN ('Customer Shortage','Stock Order')),
 shortage_need_id uuid REFERENCES public.oc_customer_shortage_needs(id),
 stock_need_id uuid REFERENCES public.min_max_stock_needs(id),
 item_id uuid NOT NULL REFERENCES public.inventory_items(id),
 quantity numeric(18,4) NOT NULL CHECK(quantity>0),
 status text NOT NULL DEFAULT 'Released' CHECK(status IN ('Released','Cancelled')),
 actor_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((source_type='Customer Shortage' AND shortage_need_id IS NOT NULL AND stock_need_id IS NULL)
    OR (source_type='Stock Order' AND stock_need_id IS NOT NULL AND shortage_need_id IS NULL)),
 UNIQUE(wo_id,shortage_need_id),UNIQUE(wo_id,stock_need_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_wo_claim_per_oc_need ON public.work_order_source_claims(shortage_need_id)
 WHERE status='Released' AND shortage_need_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS one_active_wo_claim_per_stock_need ON public.work_order_source_claims(stock_need_id)
 WHERE status='Released' AND stock_need_id IS NOT NULL;
ALTER TABLE public.work_order_source_claims ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wo_source_claims_read ON public.work_order_source_claims;
CREATE POLICY wo_source_claims_read ON public.work_order_source_claims FOR SELECT TO authenticated USING(true);

CREATE OR REPLACE FUNCTION public.release_source_linked_work_order(p_wo_id uuid,p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
 wo public.work_orders%ROWTYPE;
 sn public.min_max_stock_needs%ROWTYPE;
 n public.oc_customer_shortage_needs%ROWTYPE;
 conf public.oc_bom_line_confirmations%ROWTYPE;
 row_json jsonb;
 item public.inventory_items%ROWTYPE;
 reserved numeric; physical numeric;
BEGIN
 IF p_actor IS NULL THEN RAISE EXCEPTION 'Signed-in user required.'; END IF;
 SELECT * INTO wo FROM public.work_orders WHERE id=p_wo_id FOR UPDATE;
 IF NOT FOUND OR wo.status<>'Draft' THEN RAISE EXCEPTION 'Release requires a saved Draft WO.'; END IF;
 IF wo.source_type NOT IN ('Customer Shortage','Stock Order') THEN RAISE EXCEPTION 'Not a source-linked WO.'; END IF;
 IF wo.inventory_item_id IS NULL OR wo.work_order_qty<=0 THEN RAISE EXCEPTION 'A linked component and full positive source quantity are required.'; END IF;
 IF wo.production_owner_id IS NULL OR wo.planned_start_date IS NULL OR wo.target_completion_date IS NULL
    OR wo.target_completion_date<wo.planned_start_date THEN
    RAISE EXCEPTION 'Production Owner and valid manually selected planning dates are required.';
 END IF;
 IF wo.routing_id IS NULL OR wo.total_operations<=0 OR jsonb_array_length(coalesce(wo.operations::jsonb,'[]'::jsonb))=0 THEN
   RAISE EXCEPTION 'Valid saved Component Routing revision and operations are required before Release.';
 END IF;
 IF jsonb_array_length(coalesce(wo.raw_materials::jsonb,'[]'::jsonb))=0 THEN
   RAISE EXCEPTION 'At least one validated Raw Material request is required before Release.';
 END IF;
 SELECT * INTO item FROM public.inventory_items WHERE id=wo.inventory_item_id;
 IF NOT FOUND OR lower(coalesce(item.status,''))<>'active' THEN RAISE EXCEPTION 'Source-linked Item is inactive.'; END IF;
 IF wo.source_type='Stock Order' THEN
   IF wo.stock_need_id IS NULL OR wo.order_id IS NOT NULL OR wo.customer_shortage_need_id IS NOT NULL THEN
     RAISE EXCEPTION 'Stock Order must reference exactly one Stock Need, not an OC or BOM.';
   END IF;
   SELECT * INTO sn FROM public.min_max_stock_needs WHERE id=wo.stock_need_id FOR UPDATE;
   IF NOT FOUND OR sn.status<>'Awaiting order' OR lower(trim(sn.preferred_method)) NOT IN ('production — in-house','production — outsourced') THEN
     RAISE EXCEPTION 'Stock Need is not an eligible unclaimed Production need.';
   END IF;
   IF sn.item_id<>wo.inventory_item_id OR sn.required_quantity<>wo.work_order_qty OR lower(trim(sn.uom))<>lower(trim(wo.uom)) THEN
     RAISE EXCEPTION 'Stock Need Item, UOM or full Qty to order has changed. Refresh the Draft.';
   END IF;
   IF EXISTS(SELECT 1 FROM public.work_order_source_claims WHERE stock_need_id=sn.id AND status='Released')
      OR EXISTS(SELECT 1 FROM public.purchase_order_source_claims WHERE stock_need_id=sn.id AND status='Released') THEN
      RAISE EXCEPTION 'Another released order already claims the Stock Need.';
   END IF;
   INSERT INTO public.work_order_source_claims(wo_id,source_type,stock_need_id,item_id,quantity,actor_id)
     VALUES(wo.id,'Stock Order',sn.id,sn.item_id,sn.required_quantity,p_actor);
   UPDATE public.min_max_stock_needs SET status='Linked',updated_at=now() WHERE id=sn.id;
 ELSE
   IF wo.customer_shortage_need_id IS NULL OR wo.order_id IS NULL OR wo.stock_need_id IS NOT NULL THEN
      RAISE EXCEPTION 'Select the exact saved Customer Order component need.';
   END IF;
   SELECT * INTO n FROM public.oc_customer_shortage_needs WHERE id=wo.customer_shortage_need_id FOR UPDATE;
   IF NOT FOUND OR n.order_id<>wo.order_id OR NOT n.planning_confirmed OR lower(trim(n.preferred_method)) NOT IN ('production — in-house','production — outsourced') THEN
      RAISE EXCEPTION 'Component shortage is not a confirmed eligible Production need for this OC.';
   END IF;
   SELECT * INTO conf FROM public.oc_bom_line_confirmations WHERE id=n.confirmation_id FOR SHARE;
   IF NOT FOUND OR conf.order_id<>n.order_id OR conf.line_index<>n.oc_line_index THEN
      RAISE EXCEPTION 'Saved OC Product line/BOM confirmation changed.';
   END IF;
   SELECT value INTO row_json FROM jsonb_array_elements(conf.component_snapshot) x(value)
     WHERE coalesce(value->>'pos_no',value->>'line_no',value->>'bom_line_no')=n.bom_line_no;
   IF row_json IS NULL OR (row_json->>'item_id')::uuid<>n.inventory_item_id OR
       (SELECT count(*) FROM jsonb_array_elements(conf.component_snapshot) x(value)
         WHERE coalesce(value->>'pos_no',value->>'line_no',value->>'bom_line_no')=n.bom_line_no)<>1 THEN
       RAISE EXCEPTION 'Saved BOM component no longer matches the selected need.';
   END IF;
   SELECT coalesce(sum(reserved_qty),0) INTO reserved FROM public.oc_component_source_reservations
     WHERE confirmation_id=n.confirmation_id AND bom_line_no=n.bom_line_no;
   physical:=greatest(0,(row_json->>'qty')::numeric*conf.order_qty-reserved);
   IF physical<>n.qty_to_order OR n.qty_to_order<=0 THEN RAISE EXCEPTION 'Saved Customer Shortage quantity is stale; Planning must review before WO Release.'; END IF;
   IF n.inventory_item_id<>wo.inventory_item_id OR n.qty_to_order<>wo.work_order_qty
     OR lower(trim(n.uom))<>lower(trim(wo.uom)) OR wo.bom_line_no<>n.bom_line_no THEN
      RAISE EXCEPTION 'Saved WO component, BOM Line No., UOM or full Qty does not match the selected shortage.';
   END IF;
   IF EXISTS(SELECT 1 FROM public.work_order_source_claims WHERE shortage_need_id=n.id AND status='Released')
      OR EXISTS(SELECT 1 FROM public.purchase_order_source_claims WHERE shortage_need_id=n.id AND status='Released') THEN
      RAISE EXCEPTION 'Another released order already claims the shortage.';
   END IF;
   INSERT INTO public.work_order_source_claims(wo_id,source_type,shortage_need_id,item_id,quantity,actor_id)
     VALUES(wo.id,'Customer Shortage',n.id,n.inventory_item_id,n.qty_to_order,p_actor);
 END IF;
 -- Neither this claim nor WO release posts stock, WIP, JO or physical handovers.
 UPDATE public.work_orders SET status='Released',workflow_status='draft',updated_by=p_actor,updated_at=now()
    WHERE id=wo.id AND status='Draft';
 RETURN jsonb_build_object('id',wo.id,'wo_number',wo.wo_number,'status','Released');
END $$;
REVOKE ALL ON FUNCTION public.release_source_linked_work_order(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.release_source_linked_work_order(uuid,uuid) TO service_role;
