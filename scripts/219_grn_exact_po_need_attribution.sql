-- 219: Exact GRN source attribution for source-linked Purchase Orders.
-- Runs AFTER 218, on a backed-up TEST database. No stock amounts are changed.
-- Existing ambiguous GRN lines remain NULL and are shown as unreconciled; never guess.
ALTER TABLE public.grn_line_items
 ADD COLUMN IF NOT EXISTS po_source_claim_id uuid REFERENCES public.purchase_order_source_claims(id);
CREATE INDEX IF NOT EXISTS idx_grn_line_po_claim ON public.grn_line_items(po_source_claim_id)
 WHERE po_source_claim_id IS NOT NULL;

-- Backfill only when the PO has exactly ONE released/cancelled source claim
-- for the matched Item. The GRN must belong to that saved PO.
UPDATE public.grn_line_items li SET po_source_claim_id=q.id
FROM (
 SELECT li2.id AS line_id, MIN(cl.id::text)::uuid AS id
 FROM public.grn_line_items li2
 JOIN public.grn g ON g.id=li2.grn_id AND g.source_type='PO'
 JOIN public.purchase_order_source_claims cl ON cl.po_id=g.source_id
 JOIN public.inventory_items itm ON itm.id=cl.inventory_item_id
 WHERE upper(trim(coalesce(li2.item_code,'')))=upper(trim(itm.item_code))
 GROUP BY li2.id HAVING count(*)=1
) q WHERE li.id=q.line_id AND li.po_source_claim_id IS NULL;

CREATE OR REPLACE FUNCTION public.validate_grn_po_source_claim()
RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE g public.grn%ROWTYPE;
        cl public.purchase_order_source_claims%ROWTYPE;
        candidates integer;
        candidate uuid;
        code text;
BEGIN
 SELECT * INTO g FROM public.grn WHERE id=NEW.grn_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'GRN must exist before inserting its line.'; END IF;
 IF g.source_type<>'PO' THEN
   IF NEW.po_source_claim_id IS NOT NULL THEN RAISE EXCEPTION 'Only a PO GRN can carry a PO source claim.'; END IF;
   RETURN NEW;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.purchase_order_source_claims WHERE po_id=g.source_id) THEN
   IF NEW.po_source_claim_id IS NOT NULL THEN RAISE EXCEPTION 'PO has no source-linked claims.'; END IF;
   RETURN NEW;
 END IF;
 IF NEW.po_source_claim_id IS NOT NULL THEN
  SELECT * INTO cl FROM public.purchase_order_source_claims WHERE id=NEW.po_source_claim_id;
  IF NOT FOUND OR cl.po_id<>g.source_id THEN RAISE EXCEPTION 'Selected GRN component source is not from its Purchase Order.'; END IF;
  SELECT item_code INTO code FROM public.inventory_items WHERE id=cl.inventory_item_id;
  IF upper(trim(coalesce(NEW.item_code,'')))<>upper(trim(coalesce(code,''))) THEN
    RAISE EXCEPTION 'GRN Item does not match selected purchased need.';
  END IF;
 ELSE
  SELECT count(*),min(cl.id::text)::uuid INTO candidates,candidate
    FROM public.purchase_order_source_claims cl JOIN public.inventory_items itm ON itm.id=cl.inventory_item_id
   WHERE cl.po_id=g.source_id AND upper(trim(itm.item_code))=upper(trim(coalesce(NEW.item_code,'')));
  IF candidates=1 THEN NEW.po_source_claim_id:=candidate;
  ELSIF candidates>1 THEN
    RAISE EXCEPTION 'This PO buys the same Item for multiple needs: select an exact PO source claim for each GRN line. No receipt saved.';
  ELSE
    RAISE EXCEPTION 'GRN component is not part of a saved source-linked PO claim.';
  END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_grn_po_source_claim ON public.grn_line_items;
CREATE TRIGGER trg_grn_po_source_claim BEFORE INSERT OR UPDATE OF po_source_claim_id,item_code,grn_id
 ON public.grn_line_items FOR EACH ROW EXECUTE FUNCTION public.validate_grn_po_source_claim();

-- Read-only reconciliation: unlinked historical lines are reported, not modified.
CREATE OR REPLACE VIEW public.po_source_receipt_reconciliation AS
 SELECT cl.id AS claim_id,cl.po_id,cl.source_type,cl.shortage_need_id,cl.stock_need_id,
        cl.inventory_item_id,cl.quantity AS ordered_quantity,cl.status AS claim_status,
        coalesce(sum(CASE WHEN g.status<>'Draft' THEN li.received_qty ELSE 0 END),0)::numeric AS received_quantity,
        greatest(0,cl.quantity-coalesce(sum(CASE WHEN g.status<>'Draft' THEN li.received_qty ELSE 0 END),0))::numeric AS unreceived_quantity,
        CASE WHEN coalesce(sum(CASE WHEN g.status<>'Draft' THEN li.received_qty ELSE 0 END),0)>cl.quantity
          THEN 'OVER_RECEIVED' ELSE 'MATCHED' END AS validation_status
 FROM public.purchase_order_source_claims cl
 LEFT JOIN public.grn_line_items li ON li.po_source_claim_id=cl.id
 LEFT JOIN public.grn g ON g.id=li.grn_id AND g.source_type='PO' AND g.source_id=cl.po_id
 GROUP BY cl.id,cl.po_id,cl.source_type,cl.shortage_need_id,cl.stock_need_id,cl.inventory_item_id,cl.quantity,cl.status;

CREATE OR REPLACE VIEW public.po_unattributed_receipts AS
 SELECT g.source_id AS po_id,g.id AS grn_id,li.id AS grn_line_id,li.item_code,li.received_qty,g.status
 FROM public.grn_line_items li JOIN public.grn g ON g.id=li.grn_id
 WHERE g.source_type='PO' AND li.po_source_claim_id IS NULL
 AND EXISTS(SELECT 1 FROM public.purchase_order_source_claims cl WHERE cl.po_id=g.source_id);

-- Do not allow a same-PO GRN to be posted into stock while its source need is ambiguous.
CREATE OR REPLACE FUNCTION public.assert_grn_po_source_attribution(p_grn_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE g public.grn%ROWTYPE;
BEGIN
 SELECT * INTO g FROM public.grn WHERE id=p_grn_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'GRN not found.'; END IF;
 IF g.source_type='PO' AND EXISTS(SELECT 1 FROM public.purchase_order_source_claims WHERE po_id=g.source_id)
   AND EXISTS(SELECT 1 FROM public.grn_line_items WHERE grn_id=p_grn_id AND po_source_claim_id IS NULL) THEN
    RAISE EXCEPTION 'GRN has a component without exact PO need attribution; fix its source before Stores posting.';
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.assert_grn_po_source_attribution(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.assert_grn_po_source_attribution(uuid) TO service_role;

-- Database-side enforcement, independent of UI or API. A receipt cannot become a
-- posted Inventory source if the saved GRN line is not unambiguously attributed.
CREATE OR REPLACE FUNCTION public.guard_posted_source_po_attribution()
RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
 PERFORM public.assert_grn_po_source_attribution(NEW.grn_id);
 IF EXISTS (
   SELECT 1 FROM public.grn_line_items li
   JOIN public.grn g ON g.id=li.grn_id AND g.source_type='PO'
   JOIN public.purchase_order_source_claims cl ON cl.po_id=g.source_id
   WHERE li.id=NEW.grn_line_item_id
     AND li.po_source_claim_id IS NOT NULL
     AND NOT EXISTS(SELECT 1 FROM public.purchase_order_source_claims own
                    WHERE own.id=li.po_source_claim_id AND own.po_id=g.source_id)
 ) THEN RAISE EXCEPTION 'GRN source reference does not belong to its saved Purchase Order.'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_posted_source_po_attribution ON public.inventory_stock_sources;
CREATE TRIGGER trg_posted_source_po_attribution BEFORE INSERT OR UPDATE OF grn_id,grn_line_item_id
 ON public.inventory_stock_sources FOR EACH ROW EXECUTE FUNCTION public.guard_posted_source_po_attribution();
