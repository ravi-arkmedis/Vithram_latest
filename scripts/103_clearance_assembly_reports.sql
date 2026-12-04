-- ============================================================
-- Vithram Operating System - QCD/R/09 Clearance Recorded During
-- Assembly Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "QCD-R-09 Clearance Recorded During Assembly" tab in
-- Documents (/dashboard/documents), matching the "Clearance Recorded
-- During Assembly" paper form (Doc No: QCD/R/09, Horizontal Port) — a
-- Pump Model/Date/Pump Sr No/Our SO No/Cust PO No header, the Rotor &
-- Rotorcase Clearance table (two reading columns per clearance point),
-- the Mesh Clearance, Front Clearance, Back Clearance, Shim Thickness
-- and Height Block sections, and the Remarks/Assembled By/Inspected By
-- footer. Fixed named fields rather than dynamic rows, matching the
-- printed form's fixed layout.
--
-- Purely additive — does not touch any existing table.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.clearance_assembly_reports (
  id                                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's own
  -- reference — the printed form itself has no title field.
  title                                     TEXT,
  doc_no                                    TEXT NOT NULL DEFAULT 'QCD/R/09',
  rev_no                                    TEXT NOT NULL DEFAULT '00',
  rev_date                                  TEXT NOT NULL DEFAULT '22.12.2021',

  pump_model                                TEXT,
  date                                      TEXT,
  pump_sr_no                                TEXT,
  our_so_no                                 TEXT,
  cust_po_no                                TEXT,

  side_clearance_top_left_motor_1           TEXT,
  side_clearance_top_left_motor_2           TEXT,
  side_clearance_top_right_motor_1          TEXT,
  side_clearance_top_right_motor_2          TEXT,
  side_clearance_bottom_left_motor_1        TEXT,
  side_clearance_bottom_left_motor_2        TEXT,
  side_clearance_bottom_right_motor_1       TEXT,
  side_clearance_bottom_right_motor_2       TEXT,
  top_rotor_a_center_side_1                 TEXT,
  top_rotor_a_center_side_2                 TEXT,
  bottom_rotor_b_center_side_1              TEXT,
  bottom_rotor_b_center_side_2              TEXT,

  mesh_clearance_1st                        TEXT,
  mesh_clearance_2nd                        TEXT,
  mesh_clearance_3rd                        TEXT,

  front_clearance_top_rotor_a               TEXT,
  front_clearance_bottom_rotor_b            TEXT,

  back_clearance_top_rotor_a                TEXT,
  back_clearance_bottom_rotor_b             TEXT,

  shim_thickness_top_side                   TEXT,
  shim_thickness_bottom_side                TEXT,

  height_block_length_motor_side            TEXT,
  height_block_length_pump_side             TEXT,
  height_block_shim_thickness_motor_side    TEXT,
  height_block_shim_thickness_pump_side     TEXT,

  remarks                                   TEXT,
  assembled_by                              TEXT,
  inspected_by                              TEXT,

  order_id                                  UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  created_by                                UUID REFERENCES auth.users(id),
  created_at                                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_clearance_assembly_reports_created_at
  ON public.clearance_assembly_reports(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_clearance_assembly_reports_order_id
  ON public.clearance_assembly_reports(order_id);

ALTER TABLE public.clearance_assembly_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "clearance_assembly_reports_select_authenticated" ON public.clearance_assembly_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "clearance_assembly_reports_insert_authenticated" ON public.clearance_assembly_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "clearance_assembly_reports_update_authenticated" ON public.clearance_assembly_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS clearance_assembly_reports_updated_at ON public.clearance_assembly_reports;
CREATE TRIGGER clearance_assembly_reports_updated_at
  BEFORE UPDATE ON public.clearance_assembly_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
