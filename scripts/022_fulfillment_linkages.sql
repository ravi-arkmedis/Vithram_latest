-- ============================================================
-- 022_fulfillment_linkages.sql
-- Fulfillment Linkages & Material Traceability
-- Run manually in Supabase SQL Editor
-- NOTE: No REFERENCES constraints to avoid cross-schema FK errors.
--       Referential integrity is enforced at the application layer.
-- ============================================================

-- ────────────────────────────────────────────────────────────
-- 1. fulfillment_linkages
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.fulfillment_linkages (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Source
  source_type           text NOT NULL,
  -- e.g. 'WO-Customer Order', 'WO-Min-Max', 'PO', 'JO'

  reference_type        text,
  -- e.g. 'Work Order', 'Purchase Order', 'Job Order'

  reference_id          uuid,
  -- ID in work_orders / purchase_orders / job_orders

  reference_no          text,
  -- e.g. WO-2401, PO-1256, JO-3456

  customer_order_id     uuid,
  customer_order_no     text,

  bom_line_id           uuid,
  bom_line_no           text,

  -- Component
  component_id          uuid,
  component_code        text,
  component_name        text,
  description           text,
  drawing_no            text,
  revision_no           text,
  uom                   text DEFAULT 'Nos',

  -- Quantities
  required_qty          numeric(12,3) NOT NULL DEFAULT 0,
  produced_received_qty numeric(12,3) NOT NULL DEFAULT 0,
  accepted_qty          numeric(12,3) NOT NULL DEFAULT 0,
  rejected_qty          numeric(12,3) NOT NULL DEFAULT 0,

  -- QC
  qc_status             text DEFAULT 'Pending',
  -- Pending | Accepted | Rejected | In Progress

  -- Location
  destination_type      text,
  -- Stores | Assembly | Next Operation | QC | Rework | Rejected Stock

  current_location      text,
  current_status        text,
  -- e.g. 'Sent to Assembly', 'In QC', 'In Stores', 'Rework'

  remarks               text,

  -- Dates
  date                  date DEFAULT CURRENT_DATE,

  -- Audit (plain uuid, no FK)
  created_by            uuid,
  updated_by            uuid,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fl_reference_id    ON public.fulfillment_linkages (reference_id);
CREATE INDEX IF NOT EXISTS idx_fl_component_id    ON public.fulfillment_linkages (component_id);
CREATE INDEX IF NOT EXISTS idx_fl_source_type     ON public.fulfillment_linkages (source_type);
CREATE INDEX IF NOT EXISTS idx_fl_qc_status       ON public.fulfillment_linkages (qc_status);
CREATE INDEX IF NOT EXISTS idx_fl_date            ON public.fulfillment_linkages (date);

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.set_fl_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;
DROP TRIGGER IF EXISTS trg_fl_updated_at ON public.fulfillment_linkages;
CREATE TRIGGER trg_fl_updated_at
  BEFORE UPDATE ON public.fulfillment_linkages
  FOR EACH ROW EXECUTE FUNCTION public.set_fl_updated_at();

-- RLS
ALTER TABLE public.fulfillment_linkages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_all_fl" ON public.fulfillment_linkages;
CREATE POLICY "auth_all_fl" ON public.fulfillment_linkages
  FOR ALL TO authenticated USING (true) WITH CHECK (true);


-- ────────────────────────────────────────────────────────────
-- 2. material_traceability_events
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.material_traceability_events (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  fulfillment_linkage_id uuid NOT NULL,
  -- references fulfillment_linkages(id)

  event_type            text NOT NULL,
  -- Produced | Received | QC Pending | QC Accepted | QC Rejected |
  -- Moved To Stores | Moved To Assembly | Moved To Next Operation | Moved To Rework

  from_location         text,
  to_location           text,
  qty                   numeric(12,3) DEFAULT 0,
  status                text,

  performed_by          uuid,
  performed_by_name     text,
  remarks               text,

  event_datetime        timestamptz NOT NULL DEFAULT now(),
  created_at            timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mte_linkage_id ON public.material_traceability_events (fulfillment_linkage_id);
CREATE INDEX IF NOT EXISTS idx_mte_event_type ON public.material_traceability_events (event_type);

ALTER TABLE public.material_traceability_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_all_mte" ON public.material_traceability_events;
CREATE POLICY "auth_all_mte" ON public.material_traceability_events
  FOR ALL TO authenticated USING (true) WITH CHECK (true);


-- ────────────────────────────────────────────────────────────
-- 3. quality_inspections
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.quality_inspections (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  fulfillment_linkage_id uuid,
  reference_type        text,
  reference_id          uuid,
  reference_no          text,

  component_id          uuid,
  component_code        text,
  component_name        text,

  inspection_status     text DEFAULT 'Pending',
  -- Pending | Accepted | Rejected | Rework

  accepted_qty          numeric(12,3) DEFAULT 0,
  rejected_qty          numeric(12,3) DEFAULT 0,
  rework_qty            numeric(12,3) DEFAULT 0,

  inspector_id          uuid,
  inspector_name        text,
  inspection_date       date,
  remarks               text,

  created_by            uuid,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_qi_linkage_id ON public.quality_inspections (fulfillment_linkage_id);

CREATE OR REPLACE FUNCTION public.set_qi_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;
DROP TRIGGER IF EXISTS trg_qi_updated_at ON public.quality_inspections;
CREATE TRIGGER trg_qi_updated_at
  BEFORE UPDATE ON public.quality_inspections
  FOR EACH ROW EXECUTE FUNCTION public.set_qi_updated_at();

ALTER TABLE public.quality_inspections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_all_qi" ON public.quality_inspections;
CREATE POLICY "auth_all_qi" ON public.quality_inspections
  FOR ALL TO authenticated USING (true) WITH CHECK (true);


-- ────────────────────────────────────────────────────────────
-- 4. inventory_transactions
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.inventory_transactions (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  fulfillment_linkage_id uuid,

  item_id               uuid,
  item_code             text,
  item_name             text,

  transaction_type      text NOT NULL,
  -- Manufacturing Receipt | PO Receipt | JO Receipt |
  -- Stock Reservation | Assembly Issue | Rework Issue | Rejected Stock

  qty                   numeric(12,3) NOT NULL DEFAULT 0,
  uom                   text,

  store_location_id     uuid,
  store_location        text,

  reference_type        text,
  reference_id          uuid,
  reference_no          text,

  grn_no                text,
  stock_status          text DEFAULT 'Available',

  transaction_date      timestamptz DEFAULT now(),
  created_by            uuid,
  created_at            timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_it_linkage_id ON public.inventory_transactions (fulfillment_linkage_id);
CREATE INDEX IF NOT EXISTS idx_it_item_id    ON public.inventory_transactions (item_id);

ALTER TABLE public.inventory_transactions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_all_it" ON public.inventory_transactions;
CREATE POLICY "auth_all_it" ON public.inventory_transactions
  FOR ALL TO authenticated USING (true) WITH CHECK (true);


-- ────────────────────────────────────────────────────────────
-- 5. assembly_requirements
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.assembly_requirements (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  customer_order_id     uuid,
  customer_order_no     text,

  assembly_order_id     uuid,
  assembly_order_no     text,

  bom_line_id           uuid,
  component_id          uuid,
  component_code        text,
  component_name        text,

  required_qty          numeric(12,3) NOT NULL DEFAULT 0,
  available_qty         numeric(12,3) NOT NULL DEFAULT 0,
  shortage_qty          numeric(12,3) GENERATED ALWAYS AS (
                          GREATEST(required_qty - available_qty, 0)
                        ) STORED,
  reserved_qty          numeric(12,3) NOT NULL DEFAULT 0,

  status                text DEFAULT 'Pending',
  -- Pending | Partial | Fulfilled | Reserved

  created_by            uuid,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ar_customer_order ON public.assembly_requirements (customer_order_id);
CREATE INDEX IF NOT EXISTS idx_ar_component_id   ON public.assembly_requirements (component_id);

CREATE OR REPLACE FUNCTION public.set_ar_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;
DROP TRIGGER IF EXISTS trg_ar_updated_at ON public.assembly_requirements;
CREATE TRIGGER trg_ar_updated_at
  BEFORE UPDATE ON public.assembly_requirements
  FOR EACH ROW EXECUTE FUNCTION public.set_ar_updated_at();

ALTER TABLE public.assembly_requirements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_all_ar" ON public.assembly_requirements;
CREATE POLICY "auth_all_ar" ON public.assembly_requirements
  FOR ALL TO authenticated USING (true) WITH CHECK (true);
