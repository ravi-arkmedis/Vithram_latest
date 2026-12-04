-- ============================================================
-- 023_populate_fulfillment_linkages.sql
-- Backfills fulfillment_linkages from existing work_orders,
-- purchase_orders and job_orders.
-- Run AFTER 022_fulfillment_linkages.sql
-- Safe to re-run: uses ON CONFLICT DO NOTHING via unique reference_id + source_type
-- ============================================================

-- ────────────────────────────────────────────────────────────
-- 1. Work Orders → fulfillment_linkages
--    source_type: 'WO-Customer Order'  when source_type = 'Customer Shortage'
--    source_type: 'WO-Min-Max'         when source_type = 'Stock Order'
--    source_type: 'WO'                 for everything else
-- ────────────────────────────────────────────────────────────
INSERT INTO public.fulfillment_linkages (
  source_type,
  reference_type,
  reference_id,
  reference_no,
  customer_order_no,
  component_code,
  component_name,
  description,
  drawing_no,
  revision_no,
  uom,
  required_qty,
  produced_received_qty,
  accepted_qty,
  rejected_qty,
  qc_status,
  destination_type,
  current_location,
  current_status,
  date,
  created_at,
  updated_at
)
SELECT
  CASE
    WHEN wo.source_type = 'Customer Shortage' THEN 'WO-Customer Order'
    WHEN wo.source_type = 'Stock Order'        THEN 'WO-Min-Max'
    ELSE 'WO'
  END                                         AS source_type,
  'Work Order'                                AS reference_type,
  wo.id                                       AS reference_id,
  wo.wo_number                                AS reference_no,
  wo.customer_order_no                        AS customer_order_no,
  wo.component_code                           AS component_code,
  wo.component_name                           AS component_name,
  wo.component_name                           AS description,
  wo.drawing_no                               AS drawing_no,
  wo.revision_no                              AS revision_no,
  COALESCE(wo.uom, 'Nos')                     AS uom,
  COALESCE(wo.work_order_qty, 0)              AS required_qty,
  COALESCE(wo.completed_qty, 0)               AS produced_received_qty,
  -- accepted = completed minus rejected
  GREATEST(COALESCE(wo.completed_qty,0) - COALESCE(wo.rejected_qty,0), 0) AS accepted_qty,
  COALESCE(wo.rejected_qty, 0)               AS rejected_qty,
  -- derive qc_status from wo.qc_status
  CASE
    WHEN wo.qc_status = 'Accepted'    THEN 'Accepted'
    WHEN wo.qc_status = 'Rejected'    THEN 'Rejected'
    WHEN wo.qc_status = 'In Progress' THEN 'In Progress'
    ELSE 'Pending'
  END                                         AS qc_status,
  'Stores'                                    AS destination_type,
  'RM Stores'                                 AS current_location,
  CASE
    WHEN wo.status = 'Completed' THEN 'Sent to Stores'
    WHEN wo.status = 'In Process' THEN 'In Production'
    ELSE wo.status
  END                                         AS current_status,
  COALESCE(wo.wo_date, CURRENT_DATE)          AS date,
  wo.created_at,
  wo.updated_at
FROM work_orders wo
WHERE wo.wo_number IS NOT NULL
  AND wo.wo_number <> ''
  -- skip if already inserted (match on reference_id)
  AND NOT EXISTS (
    SELECT 1 FROM public.fulfillment_linkages fl
    WHERE fl.reference_id = wo.id
  );


-- ────────────────────────────────────────────────────────────
-- 2. Purchase Orders → fulfillment_linkages
-- ────────────────────────────────────────────────────────────
INSERT INTO public.fulfillment_linkages (
  source_type,
  reference_type,
  reference_id,
  reference_no,
  component_code,
  component_name,
  description,
  uom,
  required_qty,
  produced_received_qty,
  accepted_qty,
  rejected_qty,
  qc_status,
  destination_type,
  current_location,
  current_status,
  date,
  created_at,
  updated_at
)
SELECT
  'PO'                                        AS source_type,
  'Purchase Order'                            AS reference_type,
  po.id                                       AS reference_id,
  po.po_number                                AS reference_no,
  po.component_code                           AS component_code,
  po.component_name                           AS component_name,
  po.component_name                           AS description,
  COALESCE(po.uom, 'Nos')                     AS uom,
  COALESCE(po.po_qty, 0)                      AS required_qty,
  COALESCE(po.received_qty, 0)               AS produced_received_qty,
  COALESCE(po.received_qty, 0)               AS accepted_qty,
  0                                           AS rejected_qty,
  CASE
    WHEN po.status = 'Received'   THEN 'Accepted'
    WHEN po.status = 'Cancelled'  THEN 'Rejected'
    ELSE 'Pending'
  END                                         AS qc_status,
  'Stores'                                    AS destination_type,
  'RM Stores'                                 AS current_location,
  po.status                                   AS current_status,
  COALESCE(po.po_date, CURRENT_DATE)          AS date,
  po.created_at,
  po.updated_at
FROM purchase_orders po
WHERE po.po_number IS NOT NULL
  AND po.po_number <> ''
  AND NOT EXISTS (
    SELECT 1 FROM public.fulfillment_linkages fl
    WHERE fl.reference_id = po.id
  );


-- ────────────────────────────────────────────────────────────
-- 3. Job Orders → fulfillment_linkages
-- ────────────────────────────────────────────────────────────
INSERT INTO public.fulfillment_linkages (
  source_type,
  reference_type,
  reference_id,
  reference_no,
  component_code,
  component_name,
  description,
  uom,
  required_qty,
  produced_received_qty,
  accepted_qty,
  rejected_qty,
  qc_status,
  destination_type,
  current_location,
  current_status,
  date,
  created_at,
  updated_at
)
SELECT
  CASE
    WHEN jo.source_type = 'Customer Shortage' THEN 'JO (In-House)'
    ELSE 'JO (Vendor)'
  END                                         AS source_type,
  'Job Order'                                 AS reference_type,
  jo.id                                       AS reference_id,
  jo.jo_number                                AS reference_no,
  jo.component_code                           AS component_code,
  jo.component_name                           AS component_name,
  jo.component_name                           AS description,
  COALESCE(jo.uom, 'Nos')                     AS uom,
  COALESCE(jo.job_order_qty, 0)              AS required_qty,
  COALESCE(jo.completed_qty, 0)              AS produced_received_qty,
  COALESCE(jo.completed_qty, 0)              AS accepted_qty,
  0                                           AS rejected_qty,
  CASE
    WHEN jo.status = 'Completed' THEN 'Accepted'
    WHEN jo.status = 'Cancelled' THEN 'Rejected'
    ELSE 'Pending'
  END                                         AS qc_status,
  CASE
    WHEN jo.source_type = 'Customer Shortage' THEN 'Assembly'
    ELSE 'Stores'
  END                                         AS destination_type,
  CASE
    WHEN jo.source_type = 'Customer Shortage' THEN 'Assembly'
    ELSE 'RM Stores'
  END                                         AS current_location,
  jo.status                                   AS current_status,
  COALESCE(jo.jo_date, CURRENT_DATE)          AS date,
  jo.created_at,
  jo.updated_at
FROM job_orders jo
WHERE jo.jo_number IS NOT NULL
  AND jo.jo_number <> ''
  AND NOT EXISTS (
    SELECT 1 FROM public.fulfillment_linkages fl
    WHERE fl.reference_id = jo.id
  );
