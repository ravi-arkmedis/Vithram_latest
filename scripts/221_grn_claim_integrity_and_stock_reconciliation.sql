-- 221: Fail-closed source-claim receipt limits and read-only Inventory reconciliation.
-- Requires 200, 204-220. Apply in a backed-up TEST database after those migrations.
-- Does not backfill guessed source IDs, post Inventory, or manufacture Opening Stock receipts.

-- A created GRN line must never receive more against its exact released PO claim
-- than that claim originally ordered. Other claims for the same Item are isolated.
CREATE OR REPLACE FUNCTION public.check_exact_po_claim_receipt_limit(p_claim_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_claim public.purchase_order_source_claims%ROWTYPE;
        v_received numeric;
BEGIN
 IF p_claim_id IS NULL THEN RETURN; END IF;
 SELECT * INTO v_claim FROM public.purchase_order_source_claims
 WHERE id=p_claim_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Purchase source claim no longer exists.'; END IF;
 SELECT coalesce(sum(li.received_qty),0) INTO v_received
 FROM public.grn_line_items li
 JOIN public.grn g ON g.id=li.grn_id AND g.source_type='PO'
 WHERE li.po_source_claim_id=p_claim_id AND g.status NOT IN ('Draft','Cancelled');
 IF v_received>v_claim.quantity+0.00001 THEN
   RAISE EXCEPTION 'Exact PO need over-received: claimed %, saved receipts %. No receipt saved.',
     v_claim.quantity,v_received;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.check_exact_po_claim_receipt_limit(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_exact_po_claim_receipt_limit(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.trg_check_exact_po_claim_receipt_limit()
RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
 IF TG_OP IN ('UPDATE','DELETE') THEN
  PERFORM public.check_exact_po_claim_receipt_limit(OLD.po_source_claim_id);
 END IF;
 IF TG_OP IN ('INSERT','UPDATE') THEN
  PERFORM public.check_exact_po_claim_receipt_limit(NEW.po_source_claim_id);
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
DROP TRIGGER IF EXISTS trg_exact_po_claim_receipt_limit ON public.grn_line_items;
CREATE TRIGGER trg_exact_po_claim_receipt_limit
 AFTER INSERT OR UPDATE OR DELETE ON public.grn_line_items
 FOR EACH ROW EXECUTE FUNCTION public.trg_check_exact_po_claim_receipt_limit();

CREATE OR REPLACE FUNCTION public.trg_check_grn_claim_limits_after_header_status()
RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE r record;
BEGIN
 IF OLD.status IS DISTINCT FROM NEW.status OR OLD.source_id IS DISTINCT FROM NEW.source_id THEN
  FOR r IN SELECT DISTINCT po_source_claim_id AS claim_id
   FROM public.grn_line_items WHERE grn_id=NEW.id AND po_source_claim_id IS NOT NULL LOOP
    PERFORM public.check_exact_po_claim_receipt_limit(r.claim_id);
  END LOOP;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_check_grn_claim_limits_after_header_status ON public.grn;
CREATE TRIGGER trg_check_grn_claim_limits_after_header_status
 AFTER UPDATE OF status,source_id ON public.grn
 FOR EACH ROW EXECUTE FUNCTION public.trg_check_grn_claim_limits_after_header_status();

-- Source-by-source OC reservation reconciliation: compares the existing Inventory
-- receipt balances with actual saved OC reservations/issues, rather than a second balance.
CREATE OR REPLACE VIEW public.oc_receipt_source_integrity AS
SELECT b.id AS stock_source_id,b.inventory_item_id,b.grn_id,b.grn_number,b.heat_no,
       b.eff_current_qty AS receipt_current_before_oc_issues,
       b.eff_reserved_qty AS other_reserved_on_source,
       coalesce(r.reserved,0)::numeric AS oc_original_reserved,
       coalesce(r.issued,0)::numeric AS oc_already_issued,
       (b.eff_current_qty-coalesce(r.issued,0))::numeric AS effective_current_after_oc,
       (coalesce(r.reserved,0)-coalesce(r.issued,0))::numeric AS oc_unused_reserved,
       (b.eff_current_qty-b.eff_reserved_qty-coalesce(r.reserved,0))::numeric AS effective_free_after_oc,
       CASE WHEN coalesce(r.issued,0)>coalesce(r.reserved,0) THEN 'ISSUE_EXCEEDS_RESERVATION'
            WHEN b.eff_current_qty < coalesce(r.issued,0) THEN 'SOURCE_OVER_ISSUED'
            WHEN b.eff_current_qty-b.eff_reserved_qty < coalesce(r.reserved,0) THEN 'SOURCE_OVER_RESERVED'
            ELSE 'MATCHED' END AS reconciliation_state
FROM public.inventory_stock_source_balances b
LEFT JOIN (
 SELECT stock_source_id,sum(reserved_qty) reserved,sum(issued_qty) issued
 FROM public.oc_component_source_reservations GROUP BY stock_source_id
) r ON r.stock_source_id=b.id;

-- Unchanged historical opening transactions must not be relabelled as GRNs.
-- They are reported separately until a source-safe Opening Stock allocation workflow exists.
CREATE OR REPLACE VIEW public.oc_opening_stock_source_gaps AS
SELECT t.id AS opening_transaction_id,t.item_id AS inventory_item_id,
       t.quantity_change AS posted_quantity,t.created_at
FROM public.inventory_stock_transactions t
WHERE t.transaction_type='opening_stock';

-- Warning-only roll-up: compare source-derived totals to the Item's current balance.
-- Not all Stores/WO correction movements necessarily have source attribution;
-- a mismatch is a diagnostic, never an automatic balance adjustment.
CREATE OR REPLACE VIEW public.oc_item_source_reconciliation AS
SELECT i.id AS inventory_item_id,i.item_code,i.item_name,
       i.current_stock AS saved_current_stock,i.reserved_stock AS saved_reserved_stock,
       (i.current_stock-i.reserved_stock)::numeric AS saved_available_stock,
       coalesce(sum(s.effective_current_after_oc),0)::numeric AS receipt_source_current,
       coalesce(sum(s.oc_unused_reserved),0)::numeric AS oc_unused_reserved,
       count(s.stock_source_id) AS posted_receipt_sources,
       count(s.stock_source_id) FILTER(WHERE s.reconciliation_state<>'MATCHED') AS invalid_receipt_sources,
       CASE WHEN count(s.stock_source_id) FILTER(WHERE s.reconciliation_state<>'MATCHED')>0
          THEN 'SOURCE_INTEGRITY_ERROR'
          WHEN count(s.stock_source_id)=0 THEN 'NO_RECEIPT_SOURCE_CHECK_OPENING_STOCK'
          ELSE 'REVIEW_ITEM_WIDE_RECONCILIATION' END AS review_state
FROM public.inventory_items i
LEFT JOIN public.oc_receipt_source_integrity s ON s.inventory_item_id=i.id
GROUP BY i.id,i.item_code,i.item_name,i.current_stock,i.reserved_stock;

-- Review examples (READ ONLY):
-- SELECT * FROM public.oc_receipt_source_integrity WHERE reconciliation_state<>'MATCHED';
-- SELECT * FROM public.po_exact_receipt_reconciliation WHERE reconciliation_state<>'ATTRIBUTED';
-- SELECT * FROM public.po_unattributed_receipts;
-- SELECT * FROM public.oc_item_source_reconciliation WHERE invalid_receipt_sources>0;
