-- ============================================================
-- 024_grn.sql  —  Goods Receipt Note
-- Run in Supabase SQL Editor after 023_populate_fulfillment_linkages.sql
-- No FK REFERENCES to avoid schema-resolution errors seen in earlier scripts.
-- Foreign-key integrity is enforced at the application layer.
-- ============================================================

-- ── Main GRN header ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.grn (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Auto-generated GRN number: GRN-YYYY-NNNNN
  grn_number          text UNIQUE,

  grn_date            date NOT NULL DEFAULT CURRENT_DATE,
  status              text NOT NULL DEFAULT 'Draft',
    -- Draft | Inspected | Accepted | Partially Accepted | Rejected

  -- Source linkage (plain uuid – no FK constraint)
  source_type         text NOT NULL DEFAULT 'PO',
    -- PO | JO | Direct
  source_id           uuid,          -- id of purchase_orders or job_orders row
  source_reference_no text,          -- PO number or JO number (denormalised for display)

  -- Work Order linkage (optional – for traceability back to WO)
  work_order_id       uuid,
  wo_number           text,

  -- Component / item (denormalised for display without joins)
  component_code      text,
  component_name      text,
  uom                 text,

  -- Quantities
  po_jo_qty           numeric(14,3) NOT NULL DEFAULT 0,   -- original ordered qty
  received_qty        numeric(14,3) NOT NULL DEFAULT 0,   -- physically received
  accepted_qty        numeric(14,3) NOT NULL DEFAULT 0,   -- passed QC
  rejected_qty        numeric(14,3) NOT NULL DEFAULT 0,   -- failed QC
  pending_qty         numeric(14,3) GENERATED ALWAYS AS (received_qty - accepted_qty - rejected_qty) STORED,

  -- Supplier / Vendor
  supplier_code       text,
  supplier_name       text,

  -- Delivery details
  vehicle_no          text,
  dc_number           text,          -- Delivery Challan number
  invoice_number      text,
  invoice_date        date,
  invoice_amount      numeric(14,2),

  -- Inspection
  inspector_name      text,
  inspection_date     date,
  qc_remarks          text,
  rejection_reason    text,

  -- Destination after acceptance
  destination         text DEFAULT 'Stores',
    -- Stores | Assembly | Direct to WO

  -- Remarks
  remarks             text,

  -- Audit
  created_by          uuid,
  updated_by          uuid,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

-- Auto-generate GRN number
CREATE OR REPLACE FUNCTION public.generate_grn_number()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  yr  text := to_char(now(), 'YYYY');
  seq int;
BEGIN
  SELECT COALESCE(MAX(CAST(SPLIT_PART(grn_number, '-', 3) AS int)), 0) + 1
    INTO seq
    FROM public.grn
   WHERE grn_number LIKE 'GRN-' || yr || '-%';
  NEW.grn_number := 'GRN-' || yr || '-' || LPAD(seq::text, 5, '0');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_grn_number ON public.grn;
CREATE TRIGGER trg_grn_number
  BEFORE INSERT ON public.grn
  FOR EACH ROW
  WHEN (NEW.grn_number IS NULL OR NEW.grn_number = '')
  EXECUTE FUNCTION public.generate_grn_number();

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.set_grn_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

DROP TRIGGER IF EXISTS trg_grn_updated_at ON public.grn;
CREATE TRIGGER trg_grn_updated_at
  BEFORE UPDATE ON public.grn
  FOR EACH ROW EXECUTE FUNCTION public.set_grn_updated_at();

-- RLS
ALTER TABLE public.grn ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "auth_read_grn"   ON public.grn;
DROP POLICY IF EXISTS "auth_insert_grn" ON public.grn;
DROP POLICY IF EXISTS "auth_update_grn" ON public.grn;

CREATE POLICY "auth_read_grn"   ON public.grn FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_insert_grn" ON public.grn FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth_update_grn" ON public.grn FOR UPDATE TO authenticated USING (true);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_grn_source_id      ON public.grn(source_id);
CREATE INDEX IF NOT EXISTS idx_grn_work_order_id  ON public.grn(work_order_id);
CREATE INDEX IF NOT EXISTS idx_grn_status         ON public.grn(status);
CREATE INDEX IF NOT EXISTS idx_grn_date           ON public.grn(grn_date DESC);

-- ── GRN line items (one row per item/batch received) ─────────────────────────
CREATE TABLE IF NOT EXISTS public.grn_line_items (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grn_id           uuid NOT NULL,   -- references public.grn(id), no FK constraint

  -- Item
  item_code        text,
  item_name        text,
  uom              text,
  batch_no         text,
  heat_no          text,

  -- Quantities
  ordered_qty      numeric(14,3) DEFAULT 0,
  received_qty     numeric(14,3) DEFAULT 0,
  accepted_qty     numeric(14,3) DEFAULT 0,
  rejected_qty     numeric(14,3) DEFAULT 0,

  -- Inspection result per line
  inspection_status text DEFAULT 'Pending',
    -- Pending | Accepted | Rejected | Rework
  rejection_reason  text,
  remarks           text,

  created_at        timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.grn_line_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "auth_read_grn_lines"   ON public.grn_line_items;
DROP POLICY IF EXISTS "auth_insert_grn_lines" ON public.grn_line_items;
DROP POLICY IF EXISTS "auth_update_grn_lines" ON public.grn_line_items;
DROP POLICY IF EXISTS "auth_delete_grn_lines" ON public.grn_line_items;

CREATE POLICY "auth_read_grn_lines"   ON public.grn_line_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_insert_grn_lines" ON public.grn_line_items FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth_update_grn_lines" ON public.grn_line_items FOR UPDATE TO authenticated USING (true);
CREATE POLICY "auth_delete_grn_lines" ON public.grn_line_items FOR DELETE TO authenticated USING (true);

CREATE INDEX IF NOT EXISTS idx_grn_lines_grn_id ON public.grn_line_items(grn_id);
