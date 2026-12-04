-- ─── 018_job_orders.sql ───────────────────────────────────────────────────────
-- Run after 017_purchase_orders.sql
-- Creates: job_orders, job_order_materials, job_order_attachments tables

-- ─── job_orders ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS job_orders (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Section 1: JO Information
  jo_number             TEXT UNIQUE,          -- auto-generated: JO-YYYY-NNNNN
  jo_date               DATE NOT NULL DEFAULT CURRENT_DATE,
  status                TEXT NOT NULL DEFAULT 'Draft',
  priority              TEXT NOT NULL DEFAULT 'Medium',

  -- Section 2: Linked Information
  work_order_id         UUID REFERENCES work_orders(id) ON DELETE SET NULL,
  order_id              UUID REFERENCES orders(id)       ON DELETE SET NULL,
  bom_line_no           TEXT,
  source_type           TEXT DEFAULT 'Customer Shortage',

  -- Section 3: Component Information
  inventory_item_id     UUID REFERENCES inventory_items(id) ON DELETE SET NULL,
  component_code        TEXT,
  component_name        TEXT,
  component_category    TEXT,
  uom                   TEXT,
  job_order_qty         NUMERIC(12,3) DEFAULT 0,
  completed_qty         NUMERIC(12,3) DEFAULT 0,
  balance_qty           NUMERIC(12,3) GENERATED ALWAYS AS (job_order_qty - completed_qty) STORED,

  -- Section 4: Operation Information
  operation_code        TEXT,
  operation_name        TEXT,
  vendor_work_centre    TEXT,
  operation_to_be_done  TEXT,
  operation_description TEXT,

  -- Section 5: Vendor Information
  vendor_code           TEXT,
  vendor_name           TEXT,
  contact_person        TEXT,
  phone                 TEXT,
  email                 TEXT,

  -- Section 8: Special Instructions
  special_instructions  TEXT,

  -- Section 10: Key Dates
  material_issue_date   DATE,
  expected_return_date  DATE,

  -- Section 11: Reference & Transport
  rate_reference_po_no  TEXT,
  transport_required    TEXT DEFAULT 'Yes',
  transport_terms       TEXT DEFAULT 'To Pay',

  -- Section 12: Terms & Conditions
  payment_terms         TEXT DEFAULT '30 Days',
  inspection_on_return  TEXT DEFAULT 'Yes',
  qc_required           TEXT DEFAULT 'Yes',

  -- Remarks
  remarks               TEXT,

  -- Meta
  created_by            UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ DEFAULT NOW(),
  updated_at            TIMESTAMPTZ DEFAULT NOW()
);

-- Auto-generate JO number: JO-YYYY-NNNNN
CREATE OR REPLACE FUNCTION generate_jo_number()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  yr   TEXT := to_char(NOW(), 'YYYY');
  seq  INT;
BEGIN
  SELECT COUNT(*) + 1 INTO seq
  FROM job_orders
  WHERE jo_number LIKE 'JO-' || yr || '-%';
  NEW.jo_number := 'JO-' || yr || '-' || LPAD(seq::TEXT, 5, '0');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_jo_number ON job_orders;
CREATE TRIGGER trg_jo_number
  BEFORE INSERT ON job_orders
  FOR EACH ROW WHEN (NEW.jo_number IS NULL)
  EXECUTE FUNCTION generate_jo_number();

-- updated_at trigger
CREATE OR REPLACE FUNCTION set_updated_at_jo()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$;
DROP TRIGGER IF EXISTS trg_jo_updated_at ON job_orders;
CREATE TRIGGER trg_jo_updated_at
  BEFORE UPDATE ON job_orders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at_jo();

-- ─── job_order_materials ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS job_order_materials (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_order_id      UUID NOT NULL REFERENCES job_orders(id) ON DELETE CASCADE,
  inventory_item_id UUID REFERENCES inventory_items(id) ON DELETE SET NULL,
  material_code     TEXT,
  description       TEXT,
  heat_batch_no     TEXT,
  qty               NUMERIC(12,3) DEFAULT 0,
  uom               TEXT,
  issue_date        DATE,
  condition         TEXT DEFAULT 'Good',
  created_at        TIMESTAMPTZ DEFAULT NOW()
);

-- ─── job_order_attachments ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS job_order_attachments (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_order_id UUID NOT NULL REFERENCES job_orders(id) ON DELETE CASCADE,
  file_name    TEXT NOT NULL,
  file_path    TEXT NOT NULL,
  file_size    BIGINT,
  mime_type    TEXT,
  uploaded_by  UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

-- ─── RLS ─────────────────────────────────────────────────────────────────────
ALTER TABLE job_orders             ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_order_materials    ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_order_attachments  ENABLE ROW LEVEL SECURITY;

-- Authenticated users can read/insert/update all job orders
CREATE POLICY "auth_read_jo"   ON job_orders FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_insert_jo" ON job_orders FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth_update_jo" ON job_orders FOR UPDATE TO authenticated USING (true);

CREATE POLICY "auth_read_jom"   ON job_order_materials FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_insert_jom" ON job_order_materials FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth_update_jom" ON job_order_materials FOR UPDATE TO authenticated USING (true);
CREATE POLICY "auth_delete_jom" ON job_order_materials FOR DELETE TO authenticated USING (true);

CREATE POLICY "auth_read_joa"   ON job_order_attachments FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_insert_joa" ON job_order_attachments FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth_delete_joa" ON job_order_attachments FOR DELETE TO authenticated USING (true);

-- ─── Indexes ─────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_jo_work_order   ON job_orders(work_order_id);
CREATE INDEX IF NOT EXISTS idx_jo_order        ON job_orders(order_id);
CREATE INDEX IF NOT EXISTS idx_jo_item         ON job_orders(inventory_item_id);
CREATE INDEX IF NOT EXISTS idx_jo_status       ON job_orders(status);
CREATE INDEX IF NOT EXISTS idx_jom_jo          ON job_order_materials(job_order_id);
CREATE INDEX IF NOT EXISTS idx_joa_jo          ON job_order_attachments(job_order_id);
