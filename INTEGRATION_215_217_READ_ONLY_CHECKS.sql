-- Read-only diagnostics. Run in a TEST database AFTER migrations 204–217; no data mutation.
-- Verify Inventory authoritative balances. Expected: zero rows.
SELECT id,item_code,current_stock,reserved_stock,available_stock
FROM public.inventory_items
WHERE current_stock<0 OR reserved_stock<0 OR available_stock<0
   OR abs(available_stock-(current_stock-reserved_stock))>0.00001;

-- OC source reservation never issued beyond reserved. Expected: zero rows.
SELECT id,confirmation_id,bom_line_no,stock_source_id,reserved_qty,issued_qty
FROM public.oc_component_source_reservations
WHERE issued_qty<0 OR issued_qty>reserved_qty;

-- Original source issue's effective source allocations and correction count.
SELECT si.id as original_issue_id, si.assembly_order_id, si.bom_line_no,
       si.quantity AS first_recorded_qty,coalesce(sum(es.quantity),0) AS current_effective_qty,
       si.correction_version
FROM public.oc_assembly_source_issues si
LEFT JOIN public.oc_assembly_effective_sources es ON es.source_issue_id=si.id
GROUP BY si.id,si.assembly_order_id,si.bom_line_no,si.quantity,si.correction_version
ORDER BY si.assembly_order_id,si.created_at;

-- Per OC/BOM source coverage; one aggregate component demand must count an issued reservation once.
SELECT r.confirmation_id,r.bom_line_no,r.inventory_item_id,
       SUM(r.reserved_qty) AS original_reserved_plus_issued,
       SUM(r.issued_qty) AS issued_to_units,
       SUM(r.reserved_qty-r.issued_qty) AS still_reserved
FROM public.oc_component_source_reservations r
GROUP BY r.confirmation_id,r.bom_line_no,r.inventory_item_id
ORDER BY r.confirmation_id,r.bom_line_no;

-- Active PO vs WO source claims. Expected: no repeated stock_need_id or shortage_need_id.
SELECT stock_need_id,COUNT(*) AS active_orders FROM (
 SELECT stock_need_id FROM public.purchase_order_source_claims WHERE status='Released' AND stock_need_id IS NOT NULL
 UNION ALL SELECT stock_need_id FROM public.work_order_source_claims WHERE status='Released' AND stock_need_id IS NOT NULL
) q GROUP BY stock_need_id HAVING COUNT(*)>1;
SELECT shortage_need_id,COUNT(*) AS active_orders FROM (
 SELECT shortage_need_id FROM public.purchase_order_source_claims WHERE status='Released' AND shortage_need_id IS NOT NULL
 UNION ALL SELECT shortage_need_id FROM public.work_order_source_claims WHERE status='Released' AND shortage_need_id IS NOT NULL
) q GROUP BY shortage_need_id HAVING COUNT(*)>1;

-- Stock Need link must only be Linked when an exact active source claim exists.
SELECT n.id,n.stock_need_no,n.status
FROM public.min_max_stock_needs n
WHERE n.status='Linked' AND NOT EXISTS (
 SELECT 1 FROM public.purchase_order_source_claims p WHERE p.stock_need_id=n.id AND p.status='Released'
 UNION ALL SELECT 1 FROM public.work_order_source_claims w WHERE w.stock_need_id=n.id AND w.status='Released'
);
