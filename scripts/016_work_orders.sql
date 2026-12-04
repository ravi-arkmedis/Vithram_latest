-- =============================================================
-- 016_work_orders.sql
-- Run in Supabase SQL Editor AFTER 015_bom_tables.sql
-- =============================================================

-- ── Work Orders table ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS work_orders (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Auto-generated WO number (trigger below)
  wo_number           text UNIQUE NOT NULL DEFAULT '',

  -- Section 1: Work Order Information
  wo_date             date NOT NULL DEFAULT CURRENT_DATE,
  status              text NOT NULL DEFAULT 'Draft',          -- Draft / Planned / Released / In Process / Completed / Closed
  priority            text NOT NULL DEFAULT 'Medium',         -- Low / Medium / High / Critical

  -- Section 2: Source Information
  source_type         text,                                   -- Customer Shortage / Stock Order / Internal / Job Order
  order_id            uuid REFERENCES orders(id) ON DELETE SET NULL,
  customer_order_no   text,
  customer_name       text,
  bom_line_no         text,

  -- Section 3: Component Information
  inventory_item_id   uuid REFERENCES inventory_items(id) ON DELETE SET NULL,
  component_code      text,
  component_name      text,
  component_category  text,
  drawing_no          text,
  revision_no         text,
  uom                 text,
  make_buy            text DEFAULT 'Make',
  qc_required         text DEFAULT 'Yes',
  qc_status           text DEFAULT 'Not Started',

  -- Section 4: Quantity Information
  required_qty        numeric(12,3) DEFAULT 0,
  available_qty       numeric(12,3) DEFAULT 0,
  shortage_qty        numeric(12,3) DEFAULT 0,
  work_order_qty      numeric(12,3) DEFAULT 0,
  completed_qty       numeric(12,3) DEFAULT 0,
  rejected_qty        numeric(12,3) DEFAULT 0,
  balance_qty         numeric(12,3) GENERATED ALWAYS AS (work_order_qty - completed_qty - rejected_qty) STORED,

  -- Section 5: Routing Information
  routing_id          uuid REFERENCES routings(id) ON DELETE SET NULL,
  routing_code        text,
  routing_name        text,
  routing_revision    text,
  total_operations    int DEFAULT 0,
  estimated_hours     numeric(8,2) DEFAULT 0,

  -- Section 6: Planning Details
  planning_owner_id   uuid REFERENCES profiles(id) ON DELETE SET NULL,
  production_owner_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  planned_start_date  date,
  target_completion_date date,

  -- Workflow
  workflow_status     text DEFAULT 'draft',

  -- Work Order Operations (stored as JSONB for inline operations added in the form)
  operations          jsonb DEFAULT '[]',

  -- Meta
  notes               text,
  created_by          uuid REFERENCES profiles(id),
  updated_by          uuid REFERENCES profiles(id),
  created_at          timestamptz DEFAULT now(),
  updated_at          timestamptz DEFAULT now()
);

-- ── Auto-generate WO number ────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION generate_wo_number()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  yr   text := to_char(now(), 'YYYY');
  seq  int;
BEGIN
  SELECT COALESCE(MAX(
    CAST(
      NULLIF(regexp_replace(wo_number, '^WO-\d{4}-', '', 'g'), '') AS int
    )
  ), 0) + 1
  INTO seq
  FROM work_orders
  WHERE wo_number LIKE 'WO-' || yr || '-%';

  NEW.wo_number := 'WO-' || yr || '-' || LPAD(seq::text, 5, '0');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_wo_number ON work_orders;
CREATE TRIGGER trg_wo_number
  BEFORE INSERT ON work_orders
  FOR EACH ROW
  WHEN (NEW.wo_number = '')
  EXECUTE FUNCTION generate_wo_number();

-- ── Updated-at trigger ─────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION set_wo_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

DROP TRIGGER IF EXISTS trg_wo_updated_at ON work_orders;
CREATE TRIGGER trg_wo_updated_at
  BEFORE UPDATE ON work_orders
  FOR EACH ROW EXECUTE FUNCTION set_wo_updated_at();

-- ── RLS ───────────────────────────────────────────────────────────────────────
ALTER TABLE work_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "work_orders_select" ON work_orders;
CREATE POLICY "work_orders_select" ON work_orders
  FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "work_orders_insert" ON work_orders;
CREATE POLICY "work_orders_insert" ON work_orders
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "work_orders_update" ON work_orders;
CREATE POLICY "work_orders_update" ON work_orders
  FOR UPDATE USING (auth.role() = 'authenticated');

-- ── Index ─────────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_work_orders_order_id         ON work_orders(order_id);
CREATE INDEX IF NOT EXISTS idx_work_orders_inventory_item   ON work_orders(inventory_item_id);
CREATE INDEX IF NOT EXISTS idx_work_orders_routing          ON work_orders(routing_id);
CREATE INDEX IF NOT EXISTS idx_work_orders_status           ON work_orders(status);
