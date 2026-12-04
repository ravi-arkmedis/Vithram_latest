-- ============================================================
-- 120_grn_item_lines_and_amendments.sql
-- Run manually in the Supabase SQL Editor BEFORE using the new GRN
-- item table (Save Draft / Create GRN / Amend GRN).
--
-- Adds:
--   1. grn_line_items.qc_required      - QC flag copied from Item Master
--   2. grn.request_key                 - idempotency key (no duplicate GRN on retry / double click)
--   3. grn.amendment_count             - version counter used to detect stale amendment forms
--   4. grn_amendments                  - history of every GRN amendment
--   5. grn_save_receipt()              - one atomic function that saves a draft, creates a GRN
--                                        or amends a GRN while holding a lock on the Purchase
--                                        Order row, so two users can never over-receive the PO.
--
-- Safe to run more than once. No existing data is modified.
-- ============================================================

-- 1-3. Columns ---------------------------------------------------------------
ALTER TABLE public.grn_line_items ADD COLUMN IF NOT EXISTS qc_required boolean;

ALTER TABLE public.grn ADD COLUMN IF NOT EXISTS request_key     text;
ALTER TABLE public.grn ADD COLUMN IF NOT EXISTS amendment_count integer NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX IF NOT EXISTS uq_grn_request_key
  ON public.grn (request_key) WHERE request_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_grn_source_status
  ON public.grn (source_id, status);

-- 4. Amendment history -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.grn_amendments (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grn_id           uuid NOT NULL,          -- references public.grn(id), no FK constraint
  grn_number       text,
  amendment_no     integer NOT NULL,
  reason           text NOT NULL,
  previous_details jsonb NOT NULL,         -- { header: {...}, lines: [...] } before the amendment
  amended_details  jsonb NOT NULL,         -- same shape, after the amendment
  amended_by       uuid,
  amended_by_name  text,
  amended_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_grn_amendments_grn_id ON public.grn_amendments (grn_id, amendment_no);

ALTER TABLE public.grn_amendments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "auth_read_grn_amendments"   ON public.grn_amendments;
DROP POLICY IF EXISTS "auth_insert_grn_amendments" ON public.grn_amendments;

CREATE POLICY "auth_read_grn_amendments"   ON public.grn_amendments FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_insert_grn_amendments" ON public.grn_amendments FOR INSERT TO authenticated WITH CHECK (true);

-- 5. Atomic save function ----------------------------------------------------
-- p_action  : 'draft'  - save unfinished details (does not count against the PO)
--             'create' - create the GRN (counts against the PO)
--             'amend'  - correct an already created GRN
-- p_lines   : [{ item_code, item_name, uom, ordered_qty, received_qty, qc_required }]
-- p_header  : delivery details + display summary (built by the API)
CREATE OR REPLACE FUNCTION public.grn_save_receipt(
  p_action           text,
  p_grn_id           uuid,
  p_po_id            uuid,
  p_header           jsonb,
  p_lines            jsonb,
  p_user_id          uuid,
  p_user_name        text,
  p_reason           text,
  p_request_key      text,
  p_expected_version integer
) RETURNS uuid
LANGUAGE plpgsql
AS $$
DECLARE
  v_grn            public.grn%ROWTYPE;
  v_id             uuid;
  v_over           record;
  v_prev           jsonb;
  v_new            jsonb;
  v_old_map        jsonb;
  v_new_map        jsonb;
  v_downstream     boolean := false;
BEGIN
  IF p_action NOT IN ('draft', 'create', 'amend') THEN
    RAISE EXCEPTION 'Invalid GRN action.';
  END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' THEN
    RAISE EXCEPTION 'Item lines are required.';
  END IF;

  -- Serialise every receipt against the same Purchase Order.
  PERFORM 1 FROM public.purchase_orders WHERE id = p_po_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase Order not found.';
  END IF;

  -- Retry / double click of "Create GRN": return the receipt that already exists.
  IF p_action = 'create' AND p_request_key IS NOT NULL THEN
    SELECT id INTO v_id FROM public.grn WHERE request_key = p_request_key;
    IF FOUND THEN
      RETURN v_id;
    END IF;
  END IF;

  IF p_grn_id IS NOT NULL THEN
    SELECT * INTO v_grn FROM public.grn WHERE id = p_grn_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'GRN not found.';
    END IF;
    IF v_grn.source_id IS DISTINCT FROM p_po_id THEN
      RAISE EXCEPTION 'This GRN does not belong to the selected Purchase Order.';
    END IF;
    IF p_action IN ('draft', 'create') AND v_grn.status <> 'Draft' THEN
      RAISE EXCEPTION 'This GRN has already been created. Use Amend GRN to correct it.';
    END IF;
    IF p_action = 'amend' AND v_grn.status = 'Draft' THEN
      RAISE EXCEPTION 'A draft GRN is edited with Save Draft / Create GRN, not Amend GRN.';
    END IF;
  ELSIF p_action = 'amend' THEN
    RAISE EXCEPTION 'GRN id is required to amend a GRN.';
  END IF;

  -- Re-check the remaining quantity while holding the PO lock (create and amend only;
  -- drafts never count against the PO).
  IF p_action IN ('create', 'amend') THEN
    IF NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_lines) e WHERE (e->>'received_qty')::numeric > 0
    ) THEN
      RAISE EXCEPTION 'Enter a Received Qty greater than zero for at least one item.';
    END IF;

    FOR v_over IN
      WITH po_lines AS (
        SELECT lower(btrim(coalesce(nullif(btrim(l->>'item_code'), ''), l->>'item_description', ''))) AS k,
               CASE WHEN (l->>'po_qty') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (l->>'po_qty')::numeric ELSE 0 END AS q
          FROM public.purchase_orders po,
               jsonb_array_elements(
                 CASE WHEN jsonb_typeof(po.line_items) = 'array' THEN po.line_items ELSE '[]'::jsonb END
               ) l
         WHERE po.id = p_po_id
      ),
      ordered AS (
        SELECT k, sum(q) AS qty FROM po_lines WHERE k <> '' GROUP BY k
        UNION ALL
        SELECT lower(btrim(po.component_code)),
               CASE WHEN po.po_qty::text ~ '^-?[0-9]+(\.[0-9]+)?$' THEN po.po_qty::text::numeric ELSE 0 END
          FROM public.purchase_orders po
         WHERE po.id = p_po_id
           AND btrim(coalesce(po.component_code, '')) <> ''
           AND NOT EXISTS (SELECT 1 FROM po_lines x WHERE x.k = lower(btrim(po.component_code)))
      ),
      received AS (
        SELECT k, sum(q) AS q FROM (
          SELECT lower(btrim(li.item_code)) AS k, coalesce(li.received_qty, 0) AS q
            FROM public.grn g
            JOIN public.grn_line_items li ON li.grn_id = g.id
           WHERE g.source_type = 'PO' AND g.source_id = p_po_id
             AND g.status <> 'Draft' AND g.id IS DISTINCT FROM p_grn_id
          UNION ALL
          SELECT lower(btrim(g.component_code)), coalesce(g.received_qty, 0)
            FROM public.grn g
           WHERE g.source_type = 'PO' AND g.source_id = p_po_id
             AND g.status <> 'Draft' AND g.id IS DISTINCT FROM p_grn_id
             AND btrim(coalesce(g.component_code, '')) <> ''
             AND NOT EXISTS (SELECT 1 FROM public.grn_line_items li WHERE li.grn_id = g.id)
        ) x GROUP BY k
      ),
      mine AS (
        SELECT lower(btrim(e->>'item_code')) AS k, sum((e->>'received_qty')::numeric) AS q
          FROM jsonb_array_elements(p_lines) e
         GROUP BY 1
      )
      SELECT m.k, m.q AS qty, o.qty AS ordered, coalesce(r.q, 0) AS received
        FROM mine m
        LEFT JOIN ordered  o ON o.k = m.k
        LEFT JOIN received r ON r.k = m.k
       WHERE m.q > 0
         AND (o.qty IS NULL OR m.q > o.qty - coalesce(r.q, 0))
    LOOP
      IF v_over.ordered IS NULL THEN
        RAISE EXCEPTION 'Item % is not part of the selected Purchase Order.', upper(v_over.k);
      END IF;
      RAISE EXCEPTION 'Received Qty for % (%) is above the remaining quantity (%). Another receipt may have been created meanwhile - reload and try again.',
        upper(v_over.k), v_over.qty::double precision, (v_over.ordered - v_over.received)::double precision;
    END LOOP;
  END IF;

  -- ── Amend ────────────────────────────────────────────────────────────────
  IF p_action = 'amend' THEN
    IF btrim(coalesce(p_reason, '')) = '' THEN
      RAISE EXCEPTION 'Reason for Amendment is required.';
    END IF;
    IF p_expected_version IS DISTINCT FROM v_grn.amendment_count THEN
      RAISE EXCEPTION 'This GRN was changed after you opened it. Close the form and open it again.';
    END IF;

    v_downstream :=
         v_grn.status <> 'Created'
      OR coalesce(v_grn.accepted_qty, 0) > 0
      OR coalesce(v_grn.rejected_qty, 0) > 0
      OR v_grn.inspection_date IS NOT NULL
      OR EXISTS (
           SELECT 1 FROM public.grn_line_items li
            WHERE li.grn_id = v_grn.id
              AND (coalesce(li.accepted_qty, 0) > 0 OR coalesce(li.rejected_qty, 0) > 0
                   OR coalesce(li.inspection_status, 'Pending') <> 'Pending')
         )
      OR EXISTS (
           SELECT 1 FROM public.stores_transactions st
            WHERE st.source_type = 'GRN' AND st.source_id::text = v_grn.id::text
         );

    SELECT coalesce(jsonb_object_agg(k, q), '{}'::jsonb) INTO v_old_map FROM (
      SELECT lower(btrim(item_code)) AS k, sum(received_qty) AS q
        FROM public.grn_line_items WHERE grn_id = v_grn.id GROUP BY 1
    ) s;
    SELECT coalesce(jsonb_object_agg(k, q), '{}'::jsonb) INTO v_new_map FROM (
      SELECT lower(btrim(e->>'item_code')) AS k, sum((e->>'received_qty')::numeric) AS q
        FROM jsonb_array_elements(p_lines) e
       WHERE (e->>'received_qty')::numeric > 0 GROUP BY 1
    ) s;

    IF v_downstream AND v_old_map <> v_new_map THEN
      RAISE EXCEPTION 'QC results or stock posting already exist for this GRN, so Items and Received Qty can no longer be changed.';
    END IF;

    v_prev := jsonb_build_object(
      'header', jsonb_build_object(
        'grn_date',       v_grn.grn_date,
        'invoice_number', v_grn.invoice_number,
        'invoice_date',   v_grn.invoice_date,
        'invoice_amount', v_grn.invoice_amount,
        'vehicle_no',     v_grn.vehicle_no,
        'dc_number',      v_grn.dc_number,
        'destination',    v_grn.destination,
        'remarks',        v_grn.remarks
      ),
      'lines', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
                 'item_code', li.item_code, 'item_name', li.item_name,
                 'uom', li.uom, 'received_qty', li.received_qty
               ) ORDER BY li.created_at)
          FROM public.grn_line_items li WHERE li.grn_id = v_grn.id
      ), '[]'::jsonb)
    );

    v_new := jsonb_build_object(
      'header', jsonb_build_object(
        'grn_date',       to_jsonb(COALESCE(NULLIF(p_header->>'grn_date', '')::date, v_grn.grn_date)),
        'invoice_number', to_jsonb(NULLIF(btrim(p_header->>'invoice_number'), '')),
        'invoice_date',   to_jsonb(NULLIF(p_header->>'invoice_date', '')::date),
        'invoice_amount', to_jsonb(NULLIF(p_header->>'invoice_amount', '')::numeric),
        'vehicle_no',     to_jsonb(NULLIF(btrim(p_header->>'vehicle_no'), '')),
        'dc_number',      to_jsonb(NULLIF(btrim(p_header->>'dc_number'), '')),
        'destination',    to_jsonb(COALESCE(NULLIF(p_header->>'destination', ''), 'Stores')),
        'remarks',        to_jsonb(NULLIF(btrim(p_header->>'remarks'), ''))
      ),
      'lines', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
                 'item_code', e->>'item_code', 'item_name', e->>'item_name',
                 'uom', e->>'uom', 'received_qty', (e->>'received_qty')::numeric
               ))
          FROM jsonb_array_elements(p_lines) e
         WHERE (e->>'received_qty')::numeric > 0
      ), '[]'::jsonb)
    );

    IF v_prev = v_new THEN
      RAISE EXCEPTION 'No changes to save.';
    END IF;

    UPDATE public.grn SET
      grn_date        = (v_new->'header'->>'grn_date')::date,
      invoice_number  = v_new->'header'->>'invoice_number',
      invoice_date    = (v_new->'header'->>'invoice_date')::date,
      invoice_amount  = (v_new->'header'->>'invoice_amount')::numeric,
      vehicle_no      = v_new->'header'->>'vehicle_no',
      dc_number       = v_new->'header'->>'dc_number',
      destination     = v_new->'header'->>'destination',
      remarks         = v_new->'header'->>'remarks',
      component_code  = NULLIF(p_header->>'component_code', ''),
      component_name  = p_header->>'component_name',
      uom             = NULLIF(p_header->>'uom', ''),
      po_jo_qty       = coalesce(NULLIF(p_header->>'po_jo_qty', '')::numeric, 0),
      received_qty    = coalesce(NULLIF(p_header->>'received_qty', '')::numeric, 0),
      amendment_count = amendment_count + 1,
      updated_by      = p_user_id
    WHERE id = v_grn.id;

    -- Lines that QC / stock already use are never rewritten.
    IF NOT v_downstream THEN
      DELETE FROM public.grn_line_items WHERE grn_id = v_grn.id;
      INSERT INTO public.grn_line_items
        (grn_id, item_code, item_name, uom, ordered_qty, received_qty, qc_required, inspection_status)
      SELECT v_grn.id, e->>'item_code', e->>'item_name', e->>'uom',
             coalesce(NULLIF(e->>'ordered_qty', '')::numeric, 0),
             (e->>'received_qty')::numeric,
             CASE WHEN e->>'qc_required' IN ('true', 'false') THEN (e->>'qc_required')::boolean END,
             'Pending'
        FROM jsonb_array_elements(p_lines) e
       WHERE (e->>'received_qty')::numeric > 0;
    END IF;

    INSERT INTO public.grn_amendments
      (grn_id, grn_number, amendment_no, reason, previous_details, amended_details, amended_by, amended_by_name)
    VALUES
      (v_grn.id, v_grn.grn_number, v_grn.amendment_count + 1, btrim(p_reason), v_prev, v_new, p_user_id, p_user_name);

    RETURN v_grn.id;
  END IF;

  -- ── Draft / Create ───────────────────────────────────────────────────────
  IF p_grn_id IS NULL THEN
    INSERT INTO public.grn (
      grn_number, grn_date, status, source_type, source_id, source_reference_no,
      component_code, component_name, uom, po_jo_qty, received_qty,
      supplier_code, supplier_name,
      vehicle_no, dc_number, invoice_number, invoice_date, invoice_amount,
      inspector_name, qc_remarks, destination, remarks,
      request_key, received_by, received_by_name, created_by, updated_by
    ) VALUES (
      '',
      COALESCE(NULLIF(p_header->>'grn_date', '')::date, CURRENT_DATE),
      CASE WHEN p_action = 'create' THEN 'Created' ELSE 'Draft' END,
      'PO', p_po_id, NULLIF(p_header->>'source_reference_no', ''),
      NULLIF(p_header->>'component_code', ''), p_header->>'component_name', NULLIF(p_header->>'uom', ''),
      coalesce(NULLIF(p_header->>'po_jo_qty', '')::numeric, 0),
      coalesce(NULLIF(p_header->>'received_qty', '')::numeric, 0),
      NULLIF(p_header->>'supplier_code', ''), NULLIF(p_header->>'supplier_name', ''),
      NULLIF(btrim(p_header->>'vehicle_no'), ''), NULLIF(btrim(p_header->>'dc_number'), ''),
      NULLIF(btrim(p_header->>'invoice_number'), ''),
      NULLIF(p_header->>'invoice_date', '')::date,
      NULLIF(p_header->>'invoice_amount', '')::numeric,
      NULLIF(p_header->>'inspector_name', ''), NULLIF(p_header->>'qc_remarks', ''),
      COALESCE(NULLIF(p_header->>'destination', ''), 'Stores'), NULLIF(p_header->>'remarks', ''),
      CASE WHEN p_action = 'create' THEN p_request_key END,
      CASE WHEN p_action = 'create' THEN p_user_id END,
      CASE WHEN p_action = 'create' THEN p_user_name END,
      p_user_id, p_user_id
    ) RETURNING id INTO v_id;
  ELSE
    v_id := p_grn_id;
    UPDATE public.grn SET
      grn_date       = COALESCE(NULLIF(p_header->>'grn_date', '')::date, grn_date),
      status         = CASE WHEN p_action = 'create' THEN 'Created' ELSE 'Draft' END,
      component_code = NULLIF(p_header->>'component_code', ''),
      component_name = p_header->>'component_name',
      uom            = NULLIF(p_header->>'uom', ''),
      po_jo_qty      = coalesce(NULLIF(p_header->>'po_jo_qty', '')::numeric, 0),
      received_qty   = coalesce(NULLIF(p_header->>'received_qty', '')::numeric, 0),
      vehicle_no     = NULLIF(btrim(p_header->>'vehicle_no'), ''),
      dc_number      = NULLIF(btrim(p_header->>'dc_number'), ''),
      invoice_number = NULLIF(btrim(p_header->>'invoice_number'), ''),
      invoice_date   = NULLIF(p_header->>'invoice_date', '')::date,
      invoice_amount = NULLIF(p_header->>'invoice_amount', '')::numeric,
      inspector_name = NULLIF(p_header->>'inspector_name', ''),
      qc_remarks     = NULLIF(p_header->>'qc_remarks', ''),
      destination    = COALESCE(NULLIF(p_header->>'destination', ''), 'Stores'),
      remarks        = NULLIF(p_header->>'remarks', ''),
      request_key      = CASE WHEN p_action = 'create' THEN p_request_key ELSE request_key END,
      received_by      = CASE WHEN p_action = 'create' THEN p_user_id ELSE received_by END,
      received_by_name = CASE WHEN p_action = 'create' THEN p_user_name ELSE received_by_name END,
      updated_by     = p_user_id
    WHERE id = v_id;
    DELETE FROM public.grn_line_items WHERE grn_id = v_id;
  END IF;

  INSERT INTO public.grn_line_items
    (grn_id, item_code, item_name, uom, ordered_qty, received_qty, qc_required, inspection_status)
  SELECT v_id, e->>'item_code', e->>'item_name', e->>'uom',
         coalesce(NULLIF(e->>'ordered_qty', '')::numeric, 0),
         (e->>'received_qty')::numeric,
         CASE WHEN e->>'qc_required' IN ('true', 'false') THEN (e->>'qc_required')::boolean END,
         'Pending'
    FROM jsonb_array_elements(p_lines) e
   WHERE (e->>'received_qty')::numeric > 0;

  RETURN v_id;
END;
$$;
