-- 220: Exact-claim cancellation repair and non-destructive receipt reconciliation.
-- Requires 219. Runs on TEST DB after backup. Does not update historical stock.
-- Old 218 cancellation aggregated receipts by Item and overcounted when two needs
-- shared the same code; source attribution added in 219 permits exact accounting.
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
  -- Attribution is exact by saved GRN claim id, even when two claims buy the same Item.
  -- Ambiguous historical receipts block cancellation rather than being assigned to a need.
  IF EXISTS (
    SELECT 1 FROM public.grn g JOIN public.grn_line_items li ON li.grn_id=g.id
    WHERE g.source_type='PO' AND g.source_id=p_po_id AND g.status<>'Draft'
      AND upper(trim(coalesce(li.item_code,'')))=upper(trim(v_item_code))
      AND li.po_source_claim_id IS NULL AND coalesce(li.received_qty,0)>0
  ) THEN
    RAISE EXCEPTION 'An actual GRN receipt has no exact saved PO need link. Reconcile attribution before cancellation.';
  END IF;
  SELECT coalesce(sum(li.received_qty),0) INTO v_received
    FROM public.grn g JOIN public.grn_line_items li ON li.grn_id=g.id
    WHERE g.source_type='PO' AND g.source_id=p_po_id AND g.status<>'Draft'
       AND li.po_source_claim_id=cl.id;
  IF EXISTS (
    SELECT 1 FROM public.grn g WHERE g.source_type='PO' AND g.source_id=p_po_id
      AND g.status<>'Draft' AND coalesce(g.received_qty,0)>0
      AND NOT EXISTS(SELECT 1 FROM public.grn_line_items li WHERE li.grn_id=g.id)
  ) THEN
    RAISE EXCEPTION 'PO has legacy header-only GRN receipt. Reconcile actual lines before cancellation.';
  END IF;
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

-- A reconciled receipt must belong to the original saved PO and exact claim.
-- Legacy rows remain visible; do not silently backfill ambiguous records.
CREATE OR REPLACE VIEW public.po_exact_receipt_reconciliation AS
SELECT cl.id AS source_claim_id, cl.po_id, cl.source_type,
       cl.shortage_need_id, cl.stock_need_id, cl.inventory_item_id,
       cl.quantity AS released_order_qty, cl.status AS claim_status,
       coalesce(sum(CASE WHEN g.status <> 'Draft' THEN li.received_qty ELSE 0 END),0)::numeric AS created_grn_received_qty,
       greatest(0,cl.quantity-coalesce(sum(CASE WHEN g.status <> 'Draft' THEN li.received_qty ELSE 0 END),0))::numeric AS balance_qty,
       count(li.id) FILTER(WHERE g.status <> 'Draft') AS saved_receipt_lines,
       CASE WHEN coalesce(sum(CASE WHEN g.status <> 'Draft' THEN li.received_qty ELSE 0 END),0) > cl.quantity
         THEN 'OVER_RECEIVED'
         WHEN EXISTS (
            SELECT 1 FROM public.grn g2 JOIN public.grn_line_items li2 ON li2.grn_id=g2.id
            JOIN public.inventory_items it2 ON upper(trim(it2.item_code))=upper(trim(li2.item_code))
            WHERE g2.source_type='PO' AND g2.source_id=cl.po_id AND g2.status<>'Draft'
              AND it2.id=cl.inventory_item_id AND li2.po_source_claim_id IS NULL
         ) THEN 'UNATTRIBUTED_SAME_ITEM'
         ELSE 'ATTRIBUTED' END AS reconciliation_state
FROM public.purchase_order_source_claims cl
LEFT JOIN public.grn_line_items li ON li.po_source_claim_id=cl.id
LEFT JOIN public.grn g ON g.id=li.grn_id AND g.source_type='PO' AND g.source_id=cl.po_id
GROUP BY cl.id,cl.po_id,cl.source_type,cl.shortage_need_id,cl.stock_need_id,
         cl.inventory_item_id,cl.quantity,cl.status;

-- Read-only deployment checks. Investigate any results, do not change transactions.
-- SELECT * FROM public.po_exact_receipt_reconciliation WHERE reconciliation_state <> 'ATTRIBUTED';
-- SELECT * FROM public.po_unattributed_receipts;
