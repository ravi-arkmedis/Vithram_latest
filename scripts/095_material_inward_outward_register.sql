-- ============================================================
-- Vithram Operating System - STR/R/02 Material Inward & Outward
-- Register Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "STR-R-02 Material Inward & Outward Register" tab in
-- Documents (/dashboard/documents), matching the "MATERIAL INWARD &
-- OUTWARD REGISTER" paper form (Doc No: STR/R/02) — Vithram DC/PO
-- Number/Date, Supplier Name, Item, Supply/Received Quantity, GRN
-- Number/Date, Invoice Ref/Date, DC Ref-1/2, Status (colour-coded:
-- Completed / Invoice Pending / Rejection / GRN Verification / Under
-- Processing), and Remarks.
--
-- Purely additive — does NOT touch the existing `material_movements`
-- table (scripts/047_documents.sql), which backs the separate
-- MaterialMovementForm quick-entry form also labelled STR/R/02. Both
-- documents share the same doc number in Vithram's paper system but
-- are kept in distinct tables here.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.material_inward_outward_registers (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's own
  -- reference — the printed form itself has no title field.
  title              TEXT,
  doc_no             TEXT NOT NULL DEFAULT 'STR/R/02',
  rev_no             TEXT NOT NULL DEFAULT '00',
  rev_date           TEXT NOT NULL DEFAULT '01.12.2022',

  -- Flat list — every row is one DC/PO inward or outward line item,
  -- stored as JSONB so a sheet can hold any number of rows. Shape:
  --   [ { "dc_po_number": "...", "dc_po_date": "...", "supplier_name": "...",
  --       "item": "...", "supply_quantity": "...", "grn_number": "...",
  --       "grn_date": "...", "received_quantity": "...", "invoice_ref": "...",
  --       "invoice_date_ref": "...", "dc_ref_1": "...", "dc_ref_2": "...",
  --       "status": "...", "remarks": "..." } ]
  rows               JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Shared "Link to Order" selector used by every report tab in Documents
  -- Hub (excluding Transaction Forms and Reference Data). NULL = standalone.
  order_id           UUID REFERENCES public.orders(id) ON DELETE SET NULL,

  created_by         UUID REFERENCES auth.users(id),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_material_inward_outward_registers_created_at
  ON public.material_inward_outward_registers(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_material_inward_outward_registers_order_id
  ON public.material_inward_outward_registers(order_id);

ALTER TABLE public.material_inward_outward_registers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "material_inward_outward_registers_select_authenticated" ON public.material_inward_outward_registers
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "material_inward_outward_registers_insert_authenticated" ON public.material_inward_outward_registers
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "material_inward_outward_registers_update_authenticated" ON public.material_inward_outward_registers
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS material_inward_outward_registers_updated_at ON public.material_inward_outward_registers;
CREATE TRIGGER material_inward_outward_registers_updated_at
  BEFORE UPDATE ON public.material_inward_outward_registers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
