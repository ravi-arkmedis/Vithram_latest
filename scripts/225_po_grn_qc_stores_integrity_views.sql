-- 225: READ-ONLY reconciliation of exact PO claim → GRN line → posted Stores source.
-- Depends on 219–224 and existing Inventory source/Stores tables.
-- This is not a second inventory ledger and never creates, adjusts, or guesses stock.
-- Run on a backed-up TEST database after migration 224.
CREATE OR REPLACE VIEW public.po_claim_grn_stores_trace AS
WITH receipts AS (
 SELECT cl.id AS claim_id, cl.po_id, cl.inventory_item_id, cl.quantity AS po_qty,
        cl.status AS claim_status,
        li.id AS grn_line_id,li.grn_id,li.item_code,li.received_qty,li.accepted_qty,
        li.rejected_qty,li.inspection_status,g.status AS grn_status,
        g.grn_number,g.grn_date
 FROM public.purchase_order_source_claims cl
 LEFT JOIN public.grn_line_items li ON li.po_source_claim_id=cl.id
 LEFT JOIN public.grn g ON g.id=li.grn_id
), posted AS (
 SELECT grn_line_item_id,coalesce(sum(posted_qty),0)::numeric AS posted_qty,
        count(*) AS distinct_posted_sources
 FROM public.inventory_stock_sources
 GROUP BY grn_line_item_id
)
SELECT r.claim_id,r.po_id,r.inventory_item_id,r.po_qty,r.claim_status,
       r.grn_id,r.grn_number,r.grn_date,r.grn_line_id,r.item_code,
       coalesce(r.received_qty,0)::numeric AS received_qty,
       coalesce(r.accepted_qty,0)::numeric AS accepted_qty,
       coalesce(r.rejected_qty,0)::numeric AS rejected_qty,
       r.inspection_status,r.grn_status,
       coalesce(p.posted_qty,0)::numeric AS actually_posted_qty,
       coalesce(p.distinct_posted_sources,0)::bigint AS posted_source_count,
       CASE
         WHEN r.grn_line_id IS NULL THEN 'NO_GRN_RECEIPT'
         WHEN r.grn_status IN ('Draft','Cancelled') THEN 'NOT_CREATED'
         WHEN coalesce(p.posted_qty,0)>coalesce(r.received_qty,0) THEN 'OVER_POSTED_VS_RECEIPT'
         WHEN EXISTS (SELECT 1 FROM public.inventory_stock_sources src
            WHERE src.grn_line_item_id=r.grn_line_id AND src.inventory_item_id<>r.inventory_item_id)
           THEN 'STOCK_ITEM_MISMATCH'
         WHEN coalesce(p.posted_qty,0)>0 THEN 'POSTED_FROM_EXACT_GRN_LINE'
         ELSE 'RECEIVED_NOT_YET_POSTED'
       END AS trace_status
FROM receipts r LEFT JOIN posted p ON p.grn_line_item_id=r.grn_line_id;

CREATE OR REPLACE VIEW public.po_claim_grn_stores_integrity_failures AS
SELECT * FROM public.po_claim_grn_stores_trace
WHERE trace_status IN ('OVER_POSTED_VS_RECEIPT','STOCK_ITEM_MISMATCH');

-- Checklist to run during final integration testing (NO WRITES):
-- SELECT * FROM public.po_claim_grn_stores_integrity_failures;
-- SELECT * FROM public.po_unattributed_receipts;
-- SELECT * FROM public.po_exact_receipt_reconciliation WHERE reconciliation_state <> 'ATTRIBUTED';
-- SELECT * FROM public.oc_receipt_source_integrity WHERE reconciliation_state <> 'MATCHED';
-- SELECT * FROM public.oc_item_source_reconciliation;
-- The last two checks are diagnostic; older unallocated Opening Stock and correction
-- movements must be reviewed as real transaction sources, never converted to fake GRNs.
