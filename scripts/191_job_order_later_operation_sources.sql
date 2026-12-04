-- 191: Second / later-operation Job Order created from accepted partial returns of ONE immediately previous JO.
-- Run manually in the Supabase SQL editor. Safe to re-run. Run AFTER 182 and 190.
--
-- Additive only: no existing table, column, function or trigger is altered or replaced.
--
--   1. job_order_return_sources        the accepted return (GRN Item line) quantities a later-operation Draft JO has chosen.
--                                      A Draft row only records the choice: it reserves, deducts and sends nothing.
--                                      A row counts as USED only while its JO is sent and not Cancelled.
--   2. job_order_materials (4 columns) previous JO and Return GRN link of each processed-part row of a later JO.
--   3. jo_later_op_sources()           read-only: every accepted return (per previous JO, per GRN Item line) of a Work Order
--                                      that can still feed the next operation, with output / used / available quantity.
--                                      Used for the Create JO picker, for Draft re-validation and for the send guard, so
--                                      all three always agree.
--   4. jo_release_and_send_later_op()  ONE locked transaction: locks the chosen GRN Item lines, rechecks every source
--                                      (same WO, same previous JO, previous operation -> this operation, QC / no-QC
--                                      eligibility, remaining quantity) and then calls the existing jo_release_and_send().
--                                      Any failing check rolls back everything. The original raw material is NOT deducted
--                                      again because a later JO has no Stores issue lines.

-- 1. Chosen returns ---------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.job_order_return_sources (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_order_id           uuid NOT NULL,
  source_job_order_id    uuid NOT NULL,
  source_grn_id          uuid NOT NULL,
  source_grn_line_item_id uuid NOT NULL,
  source_grn_number      text,
  qty                    numeric(18,3) NOT NULL CHECK (qty > 0),
  uom                    text,
  created_at             timestamptz NOT NULL DEFAULT now(),
  UNIQUE (job_order_id, source_grn_line_item_id)
);

CREATE INDEX IF NOT EXISTS idx_jo_return_sources_jo   ON public.job_order_return_sources (job_order_id);
CREATE INDEX IF NOT EXISTS idx_jo_return_sources_line ON public.job_order_return_sources (source_grn_line_item_id);

ALTER TABLE public.job_order_return_sources ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_read_jo_return_sources" ON public.job_order_return_sources;
CREATE POLICY "auth_read_jo_return_sources" ON public.job_order_return_sources FOR SELECT TO authenticated USING (true);

-- 2. Processed-part rows of a later JO -------------------------------------------------------------------------------
ALTER TABLE public.job_order_materials
  ADD COLUMN IF NOT EXISTS source_job_order_id uuid,
  ADD COLUMN IF NOT EXISTS source_jo_number    text,
  ADD COLUMN IF NOT EXISTS return_grn_id       uuid,
  ADD COLUMN IF NOT EXISTS return_grn_number   text;

-- 3. Eligible accepted returns ---------------------------------------------------------------------------------------
-- Output of a line = accepted quantity (QC required) or valid physical received quantity (no QC).
-- Used quantity = quantity of sent, non-cancelled later JOs that chose the line exactly, plus (for older later JOs that
-- carry no chosen returns) their sent quantity drawn first-in-first-out, the same rule as the saved JO summary.
CREATE OR REPLACE FUNCTION public.jo_later_op_sources(
  p_work_order_id uuid,
  p_exclude_jo_id uuid DEFAULT NULL
) RETURNS TABLE (
  source_jo_id        uuid,
  source_jo_number    text,
  source_operation_id uuid,
  next_operation_id   uuid,
  grn_id              uuid,
  grn_number          text,
  grn_line_item_id    uuid,
  component_code      text,
  component_name      text,
  uom                 text,
  qc_required         boolean,
  output_qty          numeric,
  used_qty            numeric,
  available_qty       numeric
)
LANGUAGE sql STABLE
SET search_path = public
AS $$
  WITH ops AS (
    SELECT o.id, o.seq_no,
           (SELECT n.id FROM public.work_order_routing_operations n
             WHERE n.work_order_id = o.work_order_id AND n.seq_no > o.seq_no
             ORDER BY n.seq_no, n.id LIMIT 1) AS next_id
      FROM public.work_order_routing_operations o
     WHERE o.work_order_id = p_work_order_id
  ),
  src_jos AS (
    SELECT j.id, j.jo_number, j.work_order_operation_id AS op_id, ops.next_id
      FROM public.job_orders j
      JOIN ops ON ops.id = j.work_order_operation_id
     WHERE j.work_order_id = p_work_order_id
       AND ops.next_id IS NOT NULL
       AND j.sent_date IS NOT NULL
       AND lower(btrim(coalesce(j.status, ''))) <> 'cancelled'
  ),
  lines AS (
    SELECT s.id AS jo_id, s.jo_number, s.op_id, s.next_id,
           g.id AS grn_id, g.grn_number, g.created_at AS grn_created,
           l.id AS line_id, l.created_at AS line_created,
           g.component_code, g.component_name, g.uom, l.qc_required,
           CASE WHEN l.qc_required IS TRUE  THEN coalesce(l.accepted_qty, 0)
                WHEN l.qc_required IS FALSE THEN coalesce(l.received_qty, 0)
                ELSE 0 END AS out_qty
      FROM src_jos s
      JOIN public.grn g ON g.source_type = 'JO' AND g.source_id = s.id AND g.status <> 'Draft'
      JOIN public.grn_line_items l ON l.grn_id = g.id
     WHERE l.qc_required IS NOT NULL
  ),
  exact_used AS (
    SELECT rs.source_grn_line_item_id AS line_id, sum(rs.qty) AS q
      FROM public.job_order_return_sources rs
      JOIN public.job_orders j ON j.id = rs.job_order_id
     WHERE j.sent_date IS NOT NULL
       AND lower(btrim(coalesce(j.status, ''))) <> 'cancelled'
       AND (p_exclude_jo_id IS NULL OR j.id <> p_exclude_jo_id)
     GROUP BY rs.source_grn_line_item_id
  ),
  legacy_sent AS (
    SELECT ops.id AS op_id, coalesce(sum(e.qty), 0) AS q
      FROM ops
      LEFT JOIN public.job_orders nj
             ON nj.work_order_id = p_work_order_id AND nj.work_order_operation_id = ops.next_id
      LEFT JOIN public.job_order_send_entries e
             ON e.job_order_id = nj.id AND e.status = 'Active'
            AND NOT EXISTS (SELECT 1 FROM public.job_order_return_sources r WHERE r.job_order_id = nj.id)
     WHERE ops.next_id IS NOT NULL
     GROUP BY ops.id
  ),
  base AS (
    SELECT l.*, coalesce(x.q, 0) AS exact_q,
           greatest(0, l.out_qty - coalesce(x.q, 0)) AS base_qty
      FROM lines l
      LEFT JOIN exact_used x ON x.line_id = l.line_id
  ),
  fifo AS (
    SELECT b.*,
           coalesce(sum(b.base_qty) OVER (
             PARTITION BY b.op_id
             ORDER BY b.grn_created, b.grn_id, b.line_created, b.line_id
             ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
           ), 0) AS before_qty
      FROM base b
  )
  SELECT f.jo_id, f.jo_number, f.op_id, f.next_id,
         f.grn_id, f.grn_number, f.line_id,
         f.component_code, f.component_name, f.uom, f.qc_required,
         round(f.out_qty, 3),
         round(f.exact_q + least(f.base_qty, greatest(0, lg.q - f.before_qty)), 3),
         round(greatest(0, f.base_qty - least(f.base_qty, greatest(0, lg.q - f.before_qty))), 3)
    FROM fifo f
    JOIN legacy_sent lg ON lg.op_id = f.op_id
$$;

REVOKE ALL ON FUNCTION public.jo_later_op_sources(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.jo_later_op_sources(uuid, uuid) TO service_role;

-- 4. Guarded Release & Send for a later-operation JO ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.jo_release_and_send_later_op(
  p_jo_id   uuid,
  p_user_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_jo       public.job_orders%ROWTYPE;
  v_rs       record;
  v_src      record;
  v_total    numeric := 0;
  v_first_jo uuid;
  v_count    integer := 0;
BEGIN
  SELECT * INTO v_jo FROM public.job_orders WHERE id = p_jo_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The Job Order was not found. Nothing was sent.';
  END IF;

  -- A repeat / duplicate click on an already-sent JO goes straight to the original function, which posts nothing.
  IF lower(btrim(coalesce(v_jo.status, 'draft'))) <> 'draft' THEN
    RETURN public.jo_release_and_send(p_jo_id, p_user_id);
  END IF;

  IF v_jo.work_order_id IS NULL OR v_jo.work_order_operation_id IS NULL THEN
    RAISE EXCEPTION 'The Job Order has no Work Order operation. Nothing was sent.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.job_order_return_sources WHERE job_order_id = p_jo_id) THEN
    RAISE EXCEPTION 'No accepted return has been selected for this Job Order. Nothing was sent.';
  END IF;

  -- Lock the chosen GRN Item lines in a fixed order: competing sends of the same pieces are serialised, and the
  -- second one re-reads the remaining quantity only after the first has committed.
  PERFORM 1
     FROM public.grn_line_items l
    WHERE l.id IN (SELECT source_grn_line_item_id FROM public.job_order_return_sources WHERE job_order_id = p_jo_id)
    ORDER BY l.id
      FOR UPDATE;

  FOR v_rs IN
    SELECT * FROM public.job_order_return_sources WHERE job_order_id = p_jo_id ORDER BY source_grn_line_item_id
  LOOP
    v_count := v_count + 1;
    IF v_first_jo IS NULL THEN v_first_jo := v_rs.source_job_order_id; END IF;
    IF v_rs.source_job_order_id IS DISTINCT FROM v_first_jo THEN
      RAISE EXCEPTION 'The selected returns come from more than one previous Job Order. Nothing was sent.';
    END IF;

    SELECT * INTO v_src
      FROM public.jo_later_op_sources(v_jo.work_order_id, p_jo_id) s
     WHERE s.grn_line_item_id = v_rs.source_grn_line_item_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Return GRN % is no longer an eligible source for this operation. Nothing was sent.', coalesce(v_rs.source_grn_number, '');
    END IF;
    IF v_src.source_jo_id IS DISTINCT FROM v_rs.source_job_order_id
       OR v_src.grn_id IS DISTINCT FROM v_rs.source_grn_id THEN
      RAISE EXCEPTION 'Return GRN % no longer belongs to the selected previous Job Order. Nothing was sent.', coalesce(v_rs.source_grn_number, '');
    END IF;
    IF v_src.next_operation_id IS DISTINCT FROM v_jo.work_order_operation_id THEN
      RAISE EXCEPTION 'Return GRN % does not feed this Job Order''s operation. Nothing was sent.', coalesce(v_rs.source_grn_number, '');
    END IF;
    IF coalesce(v_src.component_code, '') IS DISTINCT FROM coalesce(v_jo.component_code, '') THEN
      RAISE EXCEPTION 'Return GRN % is for a different component. Nothing was sent.', coalesce(v_rs.source_grn_number, '');
    END IF;
    IF round(v_src.available_qty, 3) < round(v_rs.qty, 3) THEN
      RAISE EXCEPTION 'Return GRN % has only % available (selected %); the quantity changed after QC or another Job Order was sent. Nothing was sent.',
        coalesce(v_rs.source_grn_number, ''), round(v_src.available_qty, 3), round(v_rs.qty, 3);
    END IF;
    v_total := v_total + v_rs.qty;
  END LOOP;

  IF abs(round(v_total, 3) - round(coalesce(v_jo.job_order_qty, 0), 3)) > 0.0005 THEN
    RAISE EXCEPTION 'JO Qty (%) does not match the selected returns (%). Save the Draft again. Nothing was sent.',
      round(coalesce(v_jo.job_order_qty, 0), 3), round(v_total, 3);
  END IF;

  RETURN public.jo_release_and_send(p_jo_id, p_user_id);
END;
$$;

REVOKE ALL ON FUNCTION public.jo_release_and_send_later_op(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.jo_release_and_send_later_op(uuid, uuid) TO service_role;
