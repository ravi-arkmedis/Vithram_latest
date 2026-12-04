-- 218: Transaction-safe cancellation of released source-linked orders.
-- Requires 204-217 and preexisting GRN/Stores/JO tables. Test DB only.
-- Refuses to guess receipt attribution when two PO needs use the same Item.
CREATE TABLE IF NOT EXISTS public.source_linked_order_cancellation_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 order_kind text NOT NULL CHECK (order_kind IN ('PO','WO')),
 order_id uuid NOT NULL,
 source_claim_id uuid NOT NULL,
 source_need_id uuid NOT NULL,
 source_type text NOT NULL,
 original_order_quantity numeric(18,4) NOT NULL,
 received_or_completed_quantity numeric(18,4) NOT NULL,
 unfulfilled_balance numeric(18,4) NOT NULL,
 reason text NOT NULL,
 actor_id uuid NOT NULL,
 cancelled_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(order_kind,source_claim_id)
);
ALTER TABLE public.source_linked_order_cancellation_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS source_order_cancel_read ON public.source_linked_order_cancellation_events;
CREATE POLICY source_order_cancel_read ON public.source_linked_order_cancellation_events
 FOR SELECT TO authenticated USING (true);

CREATE OR REPLACE FUNCTION public.cancel_source_linked_purchase_order(
 p_po_id uuid,p_reason text,p_actor uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
 v_po public.purchase_orders%ROWTYPE;
 cl public.purchase_order_source_claims%ROWTYPE;
 v_received numeric;
 v_count int:=0;
 v_item_code text;
 v_total numeric;
BEGIN
 IF p_actor IS NULL OR nullif(trim(coalesce(p_reason,'')),'') IS NULL THEN
  RAISE EXCEPTION 'Signed-in user and cancellation reason required.';
 END IF;
 SELECT * INTO v_po FROM public.purchase_orders WHERE id=p_po_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Purchase Order does not exist.'; END IF;
 IF v_po.status='Cancelled' THEN RETURN jsonb_build_object('already_cancelled',true,'po_id',p_po_id); END IF;
 IF v_po.status NOT IN ('Released','Partially Received') THEN
  RAISE EXCEPTION 'Only a released source-linked PO may be cancelled here.';
 END IF;
 IF v_po.source_type NOT IN ('Customer Shortage','Stock Replenishment') THEN
  RAISE EXCEPTION 'Use the ordinary cancellation workflow for Direct/Manual POs.';
 END IF;
 -- Lock all claims before modifying any; the transaction either commits every claim or none.
 FOR cl IN SELECT * FROM public.purchase_order_source_claims
           WHERE po_id=p_po_id ORDER BY id FOR UPDATE LOOP
  v_count:=v_count+1;
  IF cl.status<>'Released' THEN RAISE EXCEPTION 'A PO source claim is not active.'; END IF;
  SELECT item_code INTO v_item_code FROM public.inventory_items WHERE id=cl.inventory_item_id;
  IF v_item_code IS NULL THEN RAISE EXCEPTION 'Missing source-linked Inventory Item.'; END IF;
  -- Do not assign a same-Item receipt to one of several OC needs by guessing.
  IF (SELECT count(*) FROM public.purchase_order_source_claims
      WHERE po_id=p_po_id AND inventory_item_id IN (SELECT id FROM public.inventory_items WHERE upper(item_code)=upper(v_item_code)))>1
    AND EXISTS (SELECT 1 FROM public.grn g JOIN public.grn_line_items li ON li.grn_id=g.id
       WHERE g.source_type='PO' AND g.source_id=p_po_id AND g.status<>'Draft'
       AND upper(coalesce(li.item_code,''))=upper(v_item_code) AND coalesce(li.received_qty,0)>0) THEN
    RAISE EXCEPTION 'Cannot attribute same-Item GRN receipt to an exact OC need. Complete line-source traceability before cancellation.';
  END IF;
  SELECT coalesce(sum(li.received_qty),0) INTO v_received
    FROM public.grn g JOIN public.grn_line_items li ON li.grn_id=g.id
    WHERE g.source_type='PO' AND g.source_id=p_po_id AND g.status<>'Draft'
       AND upper(coalesce(li.item_code,''))=upper(v_item_code);
  IF v_received>cl.quantity THEN
    RAISE EXCEPTION 'Saved received quantity exceeds this PO need. Reconcile GRN before cancellation.';
  END IF;
  INSERT INTO public.source_linked_order_cancellation_events
    (order_kind,order_id,source_claim_id,source_need_id,source_type,
     original_order_quantity,received_or_completed_quantity,unfulfilled_balance,reason,actor_id)
    VALUES('PO',p_po_id,cl.id,coalesce(cl.shortage_need_id,cl.stock_need_id),cl.source_type,
       cl.quantity,v_received,cl.quantity-v_received,trim(p_reason),p_actor);
  UPDATE public.purchase_order_source_claims SET status='Cancelled' WHERE id=cl.id;
  IF cl.stock_need_id IS NOT NULL THEN
    UPDATE public.min_max_stock_needs SET status='Awaiting order',updated_at=now()
    WHERE id=cl.stock_need_id AND status='Linked';
  END IF;
 END LOOP;
 IF v_count=0 THEN RAISE EXCEPTION 'Source-linked PO has no recorded released claims.'; END IF;
 UPDATE public.purchase_orders SET status='Cancelled',updated_by=p_actor WHERE id=p_po_id;
 RETURN jsonb_build_object('po_id',p_po_id,'status','Cancelled','source_claims',v_count);
END $$;
REVOKE ALL ON FUNCTION public.cancel_source_linked_purchase_order(uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_source_linked_purchase_order(uuid,text,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.cancel_source_linked_work_order(
 p_wo_id uuid,p_reason text,p_actor uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
 wo public.work_orders%ROWTYPE;
 cl public.work_order_source_claims%ROWTYPE;
 v_count int:=0;
BEGIN
 IF p_actor IS NULL OR nullif(trim(coalesce(p_reason,'')),'') IS NULL THEN
  RAISE EXCEPTION 'Signed-in user and reason required.';
 END IF;
 SELECT * INTO wo FROM public.work_orders WHERE id=p_wo_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Work Order does not exist.'; END IF;
 IF wo.status='Cancelled' THEN RETURN jsonb_build_object('already_cancelled',true,'wo_id',p_wo_id); END IF;
 IF wo.source_type NOT IN ('Customer Shortage','Stock Order') THEN
  RAISE EXCEPTION 'This is not a source-linked Work Order.';
 END IF;
 IF wo.status NOT IN ('Draft','Released','On Hold') THEN
  RAISE EXCEPTION 'Work Order has execution or completion; direct cancellation is unavailable.';
 END IF;
 IF EXISTS(SELECT 1 FROM public.inventory_material_issues WHERE work_order_id=p_wo_id)
     OR EXISTS(SELECT 1 FROM public.job_orders WHERE work_order_id=p_wo_id) THEN
   RAISE EXCEPTION 'Work Order already has Stores issue or Job Order; cancellation prohibited.';
 END IF;
 FOR cl IN SELECT * FROM public.work_order_source_claims
           WHERE wo_id=p_wo_id ORDER BY id FOR UPDATE LOOP
  v_count:=v_count+1;
  IF cl.status<>'Released' THEN RAISE EXCEPTION 'Source claim already changed.'; END IF;
  INSERT INTO public.source_linked_order_cancellation_events
   (order_kind,order_id,source_claim_id,source_need_id,source_type,original_order_quantity,
    received_or_completed_quantity,unfulfilled_balance,reason,actor_id)
   VALUES('WO',p_wo_id,cl.id,coalesce(cl.shortage_need_id,cl.stock_need_id),cl.source_type,
       cl.quantity,0,cl.quantity,trim(p_reason),p_actor);
  UPDATE public.work_order_source_claims SET status='Cancelled' WHERE id=cl.id;
  IF cl.stock_need_id IS NOT NULL THEN
   UPDATE public.min_max_stock_needs SET status='Awaiting order',updated_at=now()
   WHERE id=cl.stock_need_id AND status='Linked';
  END IF;
 END LOOP;
 UPDATE public.work_orders SET status='Cancelled',cancel_reason=trim(p_reason),
  cancelled_at=now(),cancelled_by=p_actor,updated_by=p_actor,updated_at=now() WHERE id=p_wo_id;
 RETURN jsonb_build_object('wo_id',p_wo_id,'status','Cancelled','source_claims',v_count);
END $$;
REVOKE ALL ON FUNCTION public.cancel_source_linked_work_order(uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_source_linked_work_order(uuid,text,uuid) TO service_role;

-- Prevent full-quantity replacements after partial receipt. The existing release
-- functions still require the originally saved full quantity, not the balance.
-- Until exact per-need GRN attribution and balance-aware release are installed,
-- blocking is safer than creating duplicate supply.
CREATE OR REPLACE FUNCTION public.prevent_unreconciled_source_replacement()
 RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
 IF EXISTS (
   SELECT 1 FROM public.source_linked_order_cancellation_events e
   WHERE e.source_need_id=coalesce(NEW.shortage_need_id,NEW.stock_need_id)
     AND e.order_kind='PO' AND e.received_or_completed_quantity>0
 ) THEN
   RAISE EXCEPTION 'Previous PO has physical receipts. Balance-aware replacement requires exact GRN-to-need attribution; do not release the full original need again.';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS prevent_unreconciled_po_replacement ON public.purchase_order_source_claims;
CREATE TRIGGER prevent_unreconciled_po_replacement BEFORE INSERT ON public.purchase_order_source_claims
 FOR EACH ROW EXECUTE FUNCTION public.prevent_unreconciled_source_replacement();
DROP TRIGGER IF EXISTS prevent_unreconciled_wo_replacement ON public.work_order_source_claims;
CREATE TRIGGER prevent_unreconciled_wo_replacement BEFORE INSERT ON public.work_order_source_claims
 FOR EACH ROW EXECUTE FUNCTION public.prevent_unreconciled_source_replacement();
