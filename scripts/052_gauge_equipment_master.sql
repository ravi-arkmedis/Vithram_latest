-- ============================================================
-- Vithram Operating System - Gauge & Inspection Equipment Master Schema
-- Run this manually in your Supabase SQL editor.
-- Additive only — does not modify or drop any existing table,
-- column, policy, or trigger.
-- ============================================================

-- 1. GAUGE & EQUIPMENT MASTER TABLE
CREATE TABLE IF NOT EXISTS public.gauge_equipment_master (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Auto-generated code (e.g. GE-0001)
  equipment_code TEXT NOT NULL UNIQUE,

  -- 1. Identification & General Data
  equipment_name TEXT NOT NULL,
  make           TEXT,
  model          TEXT,
  serial_number  TEXT,
  equipment_type TEXT NOT NULL DEFAULT 'Measurement Equipment',  -- 'Test Equipment' | 'Measurement Equipment'

  -- 2. Technical Parameters
  uom                TEXT,
  range_value        TEXT,   -- e.g. '0-25mm'
  least_count        TEXT,   -- least count / resolution
  accuracy_tolerance TEXT,
  location           TEXT,   -- location / department

  -- 3. Calibration & Quality Control Parameters
  calibration_frequency TEXT,
  last_calibration_date DATE,
  calibration_due_date  DATE,
  calibration_standard  TEXT,   -- calibration standard / reference
  status TEXT NOT NULL DEFAULT 'Active',  -- 'Active' | 'Inactive' | 'Under Calibration' | 'Scrapped'

  -- Audit
  created_by UUID REFERENCES auth.users(id),
  updated_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.gauge_equipment_master ENABLE ROW LEVEL SECURITY;

CREATE POLICY "gauge_equipment_select_authenticated" ON public.gauge_equipment_master
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "gauge_equipment_insert_authenticated" ON public.gauge_equipment_master
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "gauge_equipment_update_authenticated" ON public.gauge_equipment_master
  FOR UPDATE USING (auth.uid() IS NOT NULL);

CREATE POLICY "gauge_equipment_delete_authenticated" ON public.gauge_equipment_master
  FOR DELETE USING (auth.uid() IS NOT NULL);


-- 2. Auto-increment sequence for equipment code
CREATE SEQUENCE IF NOT EXISTS public.gauge_equipment_code_seq START 1;

-- 3. Function to generate an equipment code (GE-0001, GE-0002, ...)
CREATE OR REPLACE FUNCTION public.generate_gauge_equipment_code()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.equipment_code IS NULL OR NEW.equipment_code = '' THEN
    NEW.equipment_code := 'GE-' || LPAD(nextval('public.gauge_equipment_code_seq')::TEXT, 4, '0');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS gauge_equipment_code_trigger ON public.gauge_equipment_master;
CREATE TRIGGER gauge_equipment_code_trigger
  BEFORE INSERT ON public.gauge_equipment_master
  FOR EACH ROW EXECUTE FUNCTION public.generate_gauge_equipment_code();


-- 4. updated_at trigger (reuses the function created in 002_orders_schema.sql)
DROP TRIGGER IF EXISTS gauge_equipment_updated_at ON public.gauge_equipment_master;
CREATE TRIGGER gauge_equipment_updated_at
  BEFORE UPDATE ON public.gauge_equipment_master
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
