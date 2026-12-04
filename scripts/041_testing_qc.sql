-- 041_testing_qc.sql
-- Creates all tables needed for the Testing & QC module
-- Run manually in Supabase SQL editor

-- ── 1. testing_orders ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS testing_orders (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  testing_order_no    TEXT UNIQUE,                          -- e.g. TO-2026-00045
  assembly_order_id   UUID REFERENCES assembly_orders(id) ON DELETE SET NULL,
  asm_number          TEXT,
  work_order_id       UUID,
  wo_number           TEXT,
  order_id            UUID,
  order_number        TEXT,
  customer_name       TEXT,
  customer_order_no   TEXT,                                 -- e.g. CO-2501
  component_code      TEXT,
  component_name      TEXT,
  pump_model          TEXT,                                 -- e.g. Sanitary Pump - SP-50
  serial_no           TEXT,                                 -- e.g. SP50-26-00045
  uom                 TEXT DEFAULT 'Nos',
  test_qty            NUMERIC DEFAULT 0,
  good_qty            NUMERIC DEFAULT 0,
  rejected_qty        NUMERIC DEFAULT 0,
  rework_qty          NUMERIC DEFAULT 0,
  test_type           TEXT DEFAULT 'Hydro + Performance',  -- e.g. Hydro + Performance
  priority            TEXT DEFAULT 'Medium',               -- Low / Medium / High / Critical
  status              TEXT DEFAULT 'Testing Pending',
  -- status flow: Testing Pending → Testing In Progress → QC Pending → QC Approved → Ready for Dispatch
  qc_status           TEXT DEFAULT 'QC Pending',
  overall_result      TEXT,                                -- Passed / Failed / Pending
  overall_remarks     TEXT,
  tested_by           TEXT,
  qc_approved_by      TEXT,
  assembly_completed_on TIMESTAMPTZ,
  testing_started_on  TIMESTAMPTZ,
  testing_completed_on TIMESTAMPTZ,
  qc_approved_on      TIMESTAMPTZ,
  delivery_date       DATE,
  created_by          UUID,
  updated_by          UUID,
  created_at          TIMESTAMPTZ DEFAULT now(),
  updated_at          TIMESTAMPTZ DEFAULT now()
);

-- Auto-generate testing_order_no on insert
CREATE OR REPLACE FUNCTION generate_testing_order_no()
RETURNS TRIGGER AS $$
DECLARE
  yr TEXT := to_char(now(), 'YYYY');
  seq INT;
BEGIN
  SELECT COALESCE(MAX(
    CAST(SPLIT_PART(testing_order_no, '-', 3) AS INT)
  ), 0) + 1
  INTO seq
  FROM testing_orders
  WHERE testing_order_no LIKE 'TO-' || yr || '-%';

  NEW.testing_order_no := 'TO-' || yr || '-' || LPAD(seq::TEXT, 5, '0');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_testing_order_no ON testing_orders;
CREATE TRIGGER trg_testing_order_no
  BEFORE INSERT ON testing_orders
  FOR EACH ROW
  WHEN (NEW.testing_order_no IS NULL)
  EXECUTE FUNCTION generate_testing_order_no();

-- ── 2. testing_parameters (the test plan / parameters table) ─────────────────
CREATE TABLE IF NOT EXISTS testing_parameters (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  testing_order_id    UUID REFERENCES testing_orders(id) ON DELETE CASCADE,
  seq_no              INT DEFAULT 1,
  parameter_name      TEXT NOT NULL,               -- e.g. Hydrostatic Pressure Test
  specification_range TEXT,                        -- e.g. 0 - 15
  test_method         TEXT,                        -- e.g. IS 1348
  required_value      TEXT,                        -- e.g. 10
  uom                 TEXT,                        -- e.g. Bar
  is_mandatory        BOOLEAN DEFAULT true,
  status              TEXT DEFAULT 'Pending',      -- Pending / Passed / Failed / Not Executed
  created_at          TIMESTAMPTZ DEFAULT now()
);

-- ── 3. testing_readings (actual test execution readings) ──────────────────────
CREATE TABLE IF NOT EXISTS testing_readings (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  testing_order_id    UUID REFERENCES testing_orders(id) ON DELETE CASCADE,
  parameter_id        UUID REFERENCES testing_parameters(id) ON DELETE SET NULL,
  parameter_name      TEXT,
  required_value      TEXT,
  actual_value        TEXT,
  uom                 TEXT,
  result              TEXT DEFAULT 'Pending',      -- Passed / Failed / Pending
  remarks             TEXT,
  tested_by           TEXT,
  tested_on           TIMESTAMPTZ DEFAULT now(),
  created_by          UUID,
  created_at          TIMESTAMPTZ DEFAULT now()
);

-- ── 4. qc_checklist_items (QC Checklist) ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS testing_qc_checklist (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  testing_order_id    UUID REFERENCES testing_orders(id) ON DELETE CASCADE,
  checkpoint_name     TEXT NOT NULL,               -- e.g. Dimensions, Weld Quality
  total_points        INT DEFAULT 0,
  checked_points      INT DEFAULT 0,
  passed_points       INT DEFAULT 0,
  failed_points       INT DEFAULT 0,
  status              TEXT DEFAULT 'Pending',      -- Pending / In Progress / Passed / Failed
  remarks             TEXT,
  checked_by          TEXT,
  checked_on          TIMESTAMPTZ,
  created_at          TIMESTAMPTZ DEFAULT now()
);

-- ── 5. testing_defects (Defects / Rework tab) ─────────────────────────────────
CREATE TABLE IF NOT EXISTS testing_defects (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  testing_order_id    UUID REFERENCES testing_orders(id) ON DELETE CASCADE,
  defect_code         TEXT,
  defect_description  TEXT NOT NULL,
  defect_type         TEXT,                        -- Minor / Major / Critical
  identified_by       TEXT,
  identified_on       TIMESTAMPTZ DEFAULT now(),
  action_taken        TEXT,
  rework_by           TEXT,
  rework_completed_on TIMESTAMPTZ,
  status              TEXT DEFAULT 'Open',         -- Open / In Rework / Closed
  created_at          TIMESTAMPTZ DEFAULT now()
);

-- ── Indexes ───────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_testing_orders_asm        ON testing_orders(assembly_order_id);
CREATE INDEX IF NOT EXISTS idx_testing_orders_status     ON testing_orders(status);
CREATE INDEX IF NOT EXISTS idx_testing_parameters_order  ON testing_parameters(testing_order_id);
CREATE INDEX IF NOT EXISTS idx_testing_readings_order    ON testing_readings(testing_order_id);
CREATE INDEX IF NOT EXISTS idx_testing_qc_order          ON testing_qc_checklist(testing_order_id);
CREATE INDEX IF NOT EXISTS idx_testing_defects_order     ON testing_defects(testing_order_id);
