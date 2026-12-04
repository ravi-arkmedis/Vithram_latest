-- =============================================================
-- 036_assembly_material_enhance.sql
-- Adds missing columns to assembly_material_issues table to
-- support the Material Issue screen: specification, available_qty,
-- storage_location alias, issue_qty editable field, and
-- team/operator/work-centre context columns on assembly_orders.
-- Run after 034_assembly_material_issues.sql
-- =============================================================

-- Specification / grade of the component (e.g. SS 316, NBR, 6205 ZZ)
ALTER TABLE public.assembly_material_issues
  ADD COLUMN IF NOT EXISTS specification        text;

-- Available qty at the time of issue
ALTER TABLE public.assembly_material_issues
  ADD COLUMN IF NOT EXISTS available_qty        numeric(12,3) DEFAULT 0;

-- Issue qty (separate from issued_qty so we can stage before committing)
ALTER TABLE public.assembly_material_issues
  ADD COLUMN IF NOT EXISTS issue_qty            numeric(12,3) DEFAULT 0;

-- Lot / Batch number (alias already exists as lot_number; add batch_no too)
ALTER TABLE public.assembly_material_issues
  ADD COLUMN IF NOT EXISTS batch_no             text;

-- Issue status per line: Ready | Partial | Pending | Not Ready
ALTER TABLE public.assembly_material_issues
  ADD COLUMN IF NOT EXISTS line_status          text DEFAULT 'Pending';

-- Work centre the material is being issued to
ALTER TABLE public.assembly_material_issues
  ADD COLUMN IF NOT EXISTS work_centre          text;

-- Rack / Bin within the store
ALTER TABLE public.assembly_material_issues
  ADD COLUMN IF NOT EXISTS rack_bin             text;

-- Operator the material is issued to
ALTER TABLE public.assembly_material_issues
  ADD COLUMN IF NOT EXISTS issued_to_operator   text;

-- Reference note (e.g. "Assembly Start")
ALTER TABLE public.assembly_material_issues
  ADD COLUMN IF NOT EXISTS reference_note       text;

-- Team leader name (denormalised for quick display)
ALTER TABLE public.assembly_material_issues
  ADD COLUMN IF NOT EXISTS team_leader          text;

-- Store name (e.g. "Main Store - Finished Parts")
ALTER TABLE public.assembly_material_issues
  ADD COLUMN IF NOT EXISTS store_name           text;
