-- ============================================================
-- Vithram Operating System - QCD/R/05 Internal & Supplier NC
-- Register Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "QCD-R-05 Internal & Supplier NC Register" tab in
-- Documents (/dashboard/documents), matching the "INTERNAL & SUPPLIER
-- NC REGISTER" paper form (Doc No: QCD/R/05) — NC.No, Date, GRN Ref.No,
-- Supplier Name / House, Item Received From, Part Name & Drawing No.,
-- Total Quantity, NCQ, Nature of Nonconformance, the "Disposition"
-- group (Rework / Reject / CA), RW Qty Status, Ref. No, Status.
--
-- Purely additive — does not touch the existing `nc_registers` or
-- `internal_nc_registers` tables (scripts/047_documents.sql), which
-- back the separate quick-entry NC forms on the Forms tab.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.internal_supplier_nc_registers (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's own
  -- reference — the printed form itself has no title field.
  title        TEXT,
  doc_no       TEXT NOT NULL DEFAULT 'QCD/R/05',
  rev_no       TEXT NOT NULL DEFAULT '00',
  rev_date     TEXT NOT NULL DEFAULT '01.12.2022',

  -- Flat list — every row is one NC entry, stored as JSONB so a sheet can
  -- hold any number of rows. Shape:
  --   [ { "nc_no": "...", "date": "...", "grn_ref_no": "...",
  --       "supplier_name": "...", "item_received_from": "...",
  --       "part_name_drawing_no": "...", "total_quantity": "...",
  --       "ncq": "...", "nature_of_nonconformance": "...",
  --       "rework_qty": "...", "reject_qty": "...", "ca_qty": "...",
  --       "rw_qty_status": "...", "ref_no": "...", "status": "..." } ]
  rows         JSONB NOT NULL DEFAULT '[]'::jsonb,

  order_id     UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  created_by   UUID REFERENCES auth.users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_internal_supplier_nc_registers_created_at
  ON public.internal_supplier_nc_registers(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_internal_supplier_nc_registers_order_id
  ON public.internal_supplier_nc_registers(order_id);

ALTER TABLE public.internal_supplier_nc_registers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "internal_supplier_nc_registers_select_authenticated" ON public.internal_supplier_nc_registers
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "internal_supplier_nc_registers_insert_authenticated" ON public.internal_supplier_nc_registers
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "internal_supplier_nc_registers_update_authenticated" ON public.internal_supplier_nc_registers
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS internal_supplier_nc_registers_updated_at ON public.internal_supplier_nc_registers;
CREATE TRIGGER internal_supplier_nc_registers_updated_at
  BEFORE UPDATE ON public.internal_supplier_nc_registers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
