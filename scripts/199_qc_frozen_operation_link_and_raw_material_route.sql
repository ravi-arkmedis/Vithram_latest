-- ============================================================
-- 199_qc_frozen_operation_link_and_raw_material_route.sql
-- Run manually in the Supabase SQL Editor AFTER 140, 184, 187 and 198.
-- Safe to run again. Run it section by section: the SELECTs are read-only previews.
--
-- A. Job Order receipts: no readiness without a verified fixed-operation link
-- B. Controlled repair of the missing link for GRN-2026-00027 (JO-2026-00020) and GRN-2026-00031
-- C. Raw Material receipts: ordinary Ready to Add is closed (testing + Stores heat receiving only)
-- D. Read-only list of older raw-material receipts that already went through ordinary QC / stock
--
-- Nothing here changes QC results, QC audit rows, JO / WO history, stock, stock history or any route.
-- ============================================================

-- ------------------------------------------------------------
-- A. Ready to Add needs a verified link
--    grn_line_stores_ready_qty = script 184 version, plus:
--      * a Job Order receipt is ready only when grn_jo_trace resolved (exact fixed operation on its own
--        Work Order route). The process code / name text is never used to decide this.
--      * a Raw Material line subject to the external testing flow is never ready from the ordinary
--        GRN / QC path (its stock comes only from Stores -> Raw Material Receiving, heat by heat).
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.grn_line_is_raw_material_testing(p_line_id uuid) RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.grn_line_items li
      JOIN public.grn g ON g.id = li.grn_id
     WHERE li.id = p_line_id
       AND g.source_type = 'PO'
       AND li.qc_required IS TRUE
       AND lower(btrim(coalesce(g.status, ''))) NOT IN ('draft', 'cancelled')
       AND EXISTS (
         SELECT 1
           FROM public.inventory_items i
           JOIN public.inventory_item_types t ON t.id = i.item_type_id
          WHERE lower(btrim(i.item_code)) = lower(btrim(li.item_code))
            AND lower(btrim(t.name)) = 'raw material'
       )
  );
$$;

CREATE OR REPLACE FUNCTION public.grn_line_stores_ready_qty(p_line_id uuid) RETURNS numeric
LANGUAGE plpgsql
AS $$
DECLARE
  v_line public.grn_line_items%ROWTYPE;
  v_base numeric;
  v_src  text;
BEGIN
  SELECT * INTO v_line FROM public.grn_line_items WHERE id = p_line_id;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;
  v_base := public.grn_line_ready_qty(
    v_line.qc_required, v_line.inspection_status, v_line.received_qty, v_line.accepted_qty, v_line.stock_received_qty
  );
  IF v_base <= 0 THEN
    RETURN 0;
  END IF;
  SELECT source_type INTO v_src FROM public.grn WHERE id = v_line.grn_id;
  IF v_src = 'JO' THEN
    IF coalesce((public.grn_jo_trace(v_line.grn_id)->>'resolved')::boolean, false) IS NOT TRUE THEN
      RETURN 0;
    END IF;
    IF (public.grn_jo_destination(v_line.grn_id)->>'destination') <> 'STORES' THEN
      RETURN 0;
    END IF;
    IF public.grn_jo_is_intermediate(v_line.grn_id) THEN
      RETURN 0;
    END IF;
  END IF;
  IF v_src = 'PO' AND public.grn_line_is_raw_material_testing(p_line_id) THEN
    RETURN 0;
  END IF;
  RETURN v_base;
END;
$$;

-- ------------------------------------------------------------
-- B. Controlled repair of the missing fixed-operation link
-- B1. PREVIEW (read-only): what each affected receipt currently resolves to and what evidence exists.
-- ------------------------------------------------------------
SELECT g.grn_number,
       j.jo_number,
       w.wo_number,
       j.operation_code                                   AS jo_operation_code,
       j.work_order_operation_id                          AS jo_operation_id,
       (SELECT array_agg(DISTINCT e.work_order_operation_id)
          FROM public.job_order_send_entries e
         WHERE e.job_order_id = j.id
           AND e.work_order_operation_id IS NOT NULL)     AS sending_operation_ids,
       (SELECT count(*) FROM public.job_order_send_entries e WHERE e.job_order_id = j.id) AS sending_count,
       (SELECT count(*) FROM public.work_order_routing_operations o WHERE o.work_order_id = j.work_order_id) AS route_operations,
       public.grn_jo_trace(g.id)->>'resolved'             AS link_resolved,
       public.grn_jo_trace(g.id)->'reasons'               AS link_reasons
  FROM public.grn g
  LEFT JOIN public.job_orders j ON j.id = g.source_id
  LEFT JOIN public.work_orders w ON w.id = j.work_order_id
 WHERE g.source_type = 'JO'
   AND g.grn_number IN ('GRN-2026-00027', 'GRN-2026-00031')
 ORDER BY g.grn_number;

-- B2. REPAIR from transaction evidence (only the two receipts above, only where the link is NULL).
--     The Job Order is linked to the operation recorded on its own sending(s), and only when:
--       * all of its sendings point to exactly ONE operation,
--       * that operation belongs to the Job Order's own Work Order route,
--       * and, when the Job Order records a process code, it agrees with that operation.
--     The Work Order route itself is never changed.
WITH target AS (
  SELECT DISTINCT g.source_id AS jo_id
    FROM public.grn g
   WHERE g.source_type = 'JO'
     AND g.grn_number IN ('GRN-2026-00027', 'GRN-2026-00031')
),
evidence AS (
  SELECT j.id AS jo_id,
         array_agg(DISTINCT e.work_order_operation_id) FILTER (WHERE e.work_order_operation_id IS NOT NULL) AS ops
    FROM public.job_orders j
    JOIN target t ON t.jo_id = j.id
    LEFT JOIN public.job_order_send_entries e ON e.job_order_id = j.id
   WHERE j.work_order_operation_id IS NULL
     AND j.work_order_id IS NOT NULL
   GROUP BY j.id
)
UPDATE public.job_orders j
   SET work_order_operation_id = ev.ops[1]
  FROM evidence ev
 WHERE j.id = ev.jo_id
   AND cardinality(ev.ops) = 1
   AND EXISTS (
     SELECT 1 FROM public.work_order_routing_operations o
      WHERE o.id = ev.ops[1]
        AND o.work_order_id = j.work_order_id
        AND (
          NULLIF(btrim(coalesce(j.operation_code, '')), '') IS NULL
          OR lower(btrim(o.operation_code)) = lower(btrim(j.operation_code))
        )
   );

-- B3. If the sendings carry no operation id either (their link was cleared when the route records were rebuilt),
--     verify the candidate against the Work Order's own saved route snapshot (work_orders.operations) FIRST.
--     PREVIEW (read-only): a candidate is listed only when the Job Order's process code appears exactly once in
--     the Work Order's snapshot AND exactly once in its fixed route records, at the same position.
SELECT g.grn_number, j.jo_number, w.wo_number, j.operation_code,
       o.id AS candidate_operation_id, o.seq_no AS candidate_seq_no, o.operation_name
  FROM public.grn g
  JOIN public.job_orders j ON j.id = g.source_id
  JOIN public.work_orders w ON w.id = j.work_order_id
  JOIN public.work_order_routing_operations o
    ON o.work_order_id = j.work_order_id
   AND lower(btrim(o.operation_code)) = lower(btrim(j.operation_code))
 WHERE g.source_type = 'JO'
   AND g.grn_number IN ('GRN-2026-00027', 'GRN-2026-00031')
   AND j.work_order_operation_id IS NULL
   AND NULLIF(btrim(coalesce(j.operation_code, '')), '') IS NOT NULL
   AND w.operations IS NOT NULL
   AND jsonb_typeof(w.operations::jsonb) = 'array'
   AND (SELECT count(*) FROM jsonb_array_elements(w.operations::jsonb) s
         WHERE lower(btrim(s->>'op_code')) = lower(btrim(j.operation_code))) = 1
   AND (SELECT count(*) FROM public.work_order_routing_operations x
         WHERE x.work_order_id = j.work_order_id
           AND lower(btrim(x.operation_code)) = lower(btrim(j.operation_code))) = 1
   AND (SELECT coalesce(NULLIF(s->>'seq', '')::integer, 0) FROM jsonb_array_elements(w.operations::jsonb) s
         WHERE lower(btrim(s->>'op_code')) = lower(btrim(j.operation_code))) = o.seq_no;

-- B4. Apply the B3 candidates ONLY after you have reviewed the B3 preview and agree with it.
UPDATE public.job_orders j
   SET work_order_operation_id = o.id
  FROM public.grn g, public.work_orders w, public.work_order_routing_operations o
 WHERE g.source_id = j.id
   AND g.source_type = 'JO'
   AND g.grn_number IN ('GRN-2026-00027', 'GRN-2026-00031')
   AND w.id = j.work_order_id
   AND o.work_order_id = j.work_order_id
   AND lower(btrim(o.operation_code)) = lower(btrim(j.operation_code))
   AND j.work_order_operation_id IS NULL
   AND NULLIF(btrim(coalesce(j.operation_code, '')), '') IS NOT NULL
   AND w.operations IS NOT NULL
   AND jsonb_typeof(w.operations::jsonb) = 'array'
   AND (SELECT count(*) FROM jsonb_array_elements(w.operations::jsonb) s
         WHERE lower(btrim(s->>'op_code')) = lower(btrim(j.operation_code))) = 1
   AND (SELECT count(*) FROM public.work_order_routing_operations x
         WHERE x.work_order_id = j.work_order_id
           AND lower(btrim(x.operation_code)) = lower(btrim(j.operation_code))) = 1
   AND (SELECT coalesce(NULLIF(s->>'seq', '')::integer, 0) FROM jsonb_array_elements(w.operations::jsonb) s
         WHERE lower(btrim(s->>'op_code')) = lower(btrim(j.operation_code))) = o.seq_no;

-- B5. Give the repaired Job Orders' own sendings the same operation link (only where it is empty).
--     A sending is created for its Job Order's operation, so it is the same value by construction.
UPDATE public.job_order_send_entries e
   SET work_order_operation_id = j.work_order_operation_id
  FROM public.job_orders j
 WHERE e.job_order_id = j.id
   AND e.work_order_operation_id IS NULL
   AND j.work_order_operation_id IS NOT NULL
   AND j.id IN (
     SELECT g.source_id FROM public.grn g
      WHERE g.source_type = 'JO' AND g.grn_number IN ('GRN-2026-00027', 'GRN-2026-00031')
   );

-- B6. Re-derive the Ready for Stores flag of the two receipts from their saved facts.
--     This touches only grn.ready_for_stores. It never posts stock and never changes a QC result.
SELECT public.grn_refresh_ready_flag(g.id)
  FROM public.grn g
 WHERE g.source_type = 'JO'
   AND g.grn_number IN ('GRN-2026-00027', 'GRN-2026-00031');

-- B7. VERIFY (read-only): a receipt is repaired only when link_resolved = true here.
SELECT g.grn_number, j.jo_number,
       public.grn_jo_trace(g.id)->>'resolved'       AS link_resolved,
       public.grn_jo_trace(g.id)->>'output_mode'    AS output_mode,
       public.grn_jo_trace(g.id)->>'operation_code' AS operation_code,
       public.grn_jo_trace(g.id)->'reasons'         AS link_reasons,
       g.ready_for_stores,
       (SELECT coalesce(sum(public.grn_line_stores_ready_qty(li.id)), 0)
          FROM public.grn_line_items li WHERE li.grn_id = g.id) AS ready_to_add_qty,
       (SELECT coalesce(sum(li.accepted_qty), 0)
          FROM public.grn_line_items li WHERE li.grn_id = g.id) AS accepted_qty,
       (SELECT coalesce(sum(li.stock_received_qty), 0)
          FROM public.grn_line_items li WHERE li.grn_id = g.id) AS posted_qty
  FROM public.grn g
  LEFT JOIN public.job_orders j ON j.id = g.source_id
 WHERE g.source_type = 'JO'
   AND g.grn_number IN ('GRN-2026-00027', 'GRN-2026-00031')
 ORDER BY g.grn_number;

-- ------------------------------------------------------------
-- D. Older raw-material receipts that already went through ordinary QC and/or stock (READ-ONLY)
--    These are reconciliation exceptions for developer investigation. Nothing is converted, posted or undone.
-- ------------------------------------------------------------
SELECT g.grn_number,
       g.status                                   AS grn_status,
       li.item_code,
       li.item_name,
       li.received_qty,
       li.inspection_status                       AS ordinary_qc_status,
       li.accepted_qty                            AS ordinary_qc_accepted,
       li.rejected_qty                            AS ordinary_qc_rejected,
       li.stock_received_qty                      AS stock_posted_on_line,
       (SELECT count(*) FROM public.grn_line_heat_sources hs WHERE hs.grn_line_item_id = li.id) AS heat_rows,
       (SELECT coalesce(sum(hs.stock_received_qty), 0) FROM public.grn_line_heat_sources hs WHERE hs.grn_line_item_id = li.id) AS stock_posted_from_heats,
       (SELECT count(*) FROM public.stores_transactions st WHERE st.grn_line_item_id = li.id)  AS stores_transactions,
       (SELECT count(*) FROM public.grn_qc_audit a WHERE a.grn_id = li.grn_id)                 AS qc_audit_rows_on_grn
  FROM public.grn_line_items li
  JOIN public.grn g ON g.id = li.grn_id
 WHERE public.grn_line_is_raw_material_testing(li.id)
   AND (
        coalesce(li.inspection_status, 'Pending') <> 'Pending'
     OR coalesce(li.accepted_qty, 0) > 0
     OR coalesce(li.rejected_qty, 0) > 0
     OR coalesce(li.stock_received_qty, 0) > 0
   )
 ORDER BY g.grn_number, li.item_code;
