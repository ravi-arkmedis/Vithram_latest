-- ============================================================
-- Vithram Operating System - SER/R/01 Service Call Register Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "SER-R-01 Service Call Register" tab in Documents
-- (/dashboard/documents), matching the "SERVICE CALL REGISTER" paper form
-- (Doc No: SER/R/01) — five grouped sections: Call details, Product
-- Received Details, If Post Warranty, If Under Warranty, Supplied Details.
--
-- Brand new module — does not touch any existing table.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.service_call_registers (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's own
  -- reference — the printed form itself has no title field.
  title        TEXT,
  doc_no       TEXT NOT NULL DEFAULT 'SER/R/01',
  rev_no       TEXT NOT NULL DEFAULT '00',
  rev_date     TEXT NOT NULL DEFAULT '01.12.2022',

  -- Flat list — every row is one service call entry, stored as JSONB so a
  -- register can hold any number of rows. Shape:
  --   [ { "date": "...", "customer_name": "...", "item_name": "...",
  --       "specification": "...", "nature_of_problems": "...",
  --       "dc_no": "...", "product_received_date": "...", "qty": "...",
  --       "warranty_status": "...",
  --       "service_person_name": "...", "service_report_ref": "...",
  --       "post_warranty_inv_no": "...", "post_warranty_date": "...",
  --       "service_centre_name": "...", "our_dc_no": "...",
  --       "under_warranty_date": "...",
  --       "service_ref_no": "...", "received_date": "...",
  --       "our_inv_no": "...", "supplied_date": "..." } ]
  rows         JSONB NOT NULL DEFAULT '[]'::jsonb,

  created_by   UUID REFERENCES auth.users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_service_call_registers_created_at
  ON public.service_call_registers(created_at DESC);

ALTER TABLE public.service_call_registers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "service_call_registers_select_authenticated" ON public.service_call_registers
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "service_call_registers_insert_authenticated" ON public.service_call_registers
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "service_call_registers_update_authenticated" ON public.service_call_registers
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS service_call_registers_updated_at ON public.service_call_registers;
CREATE TRIGGER service_call_registers_updated_at
  BEFORE UPDATE ON public.service_call_registers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
