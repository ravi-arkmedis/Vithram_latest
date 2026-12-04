-- ============================================================
-- Vithram Operating System - STR/R/04 Material Requisition cum
-- Issue Register Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "STR-R-04 Material Issue Register" tab in Documents
-- (/dashboard/documents), matching the "MATERIAL REQUISITION CUM ISSUE
-- REGISTER" paper form (Doc No: STR/R/04) — a flat table of Date,
-- Requested By, Department, Purpose, Raw Material Description, Required
-- Quantity, Issued Quantity, Issued By, Received By.
--
-- Purely additive — does not touch the existing "STR-R-02 Material
-- Movement" form (components/screens/forms/MaterialMovementForm.tsx),
-- which is a different document (STR/R/02) entirely.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.material_issue_registers (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's own
  -- reference — the printed form itself has no title field.
  title        TEXT,
  doc_no       TEXT NOT NULL DEFAULT 'STR/R/04',
  rev_no       TEXT NOT NULL DEFAULT '00',
  rev_date     TEXT NOT NULL DEFAULT '01.12.2022',

  -- Flat list — every row is one material requisition/issue entry, stored
  -- as JSONB so a sheet can hold any number of rows. Shape:
  --   [ { "date": "...", "requested_by": "...", "department": "...",
  --       "purpose": "...", "raw_material_description": "...",
  --       "required_quantity": "...", "issued_quantity": "...",
  --       "issued_by": "...", "received_by": "..." } ]
  rows         JSONB NOT NULL DEFAULT '[]'::jsonb,

  created_by   UUID REFERENCES auth.users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_material_issue_registers_created_at
  ON public.material_issue_registers(created_at DESC);

ALTER TABLE public.material_issue_registers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "material_issue_registers_select_authenticated" ON public.material_issue_registers
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "material_issue_registers_insert_authenticated" ON public.material_issue_registers
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "material_issue_registers_update_authenticated" ON public.material_issue_registers
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS material_issue_registers_updated_at ON public.material_issue_registers;
CREATE TRIGGER material_issue_registers_updated_at
  BEFORE UPDATE ON public.material_issue_registers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
