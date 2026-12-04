-- ============================================================
-- Vithram Operating System - PRD/R/02 Route Card Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "PRD-R-02 Route Card" tab in Documents
-- (/dashboard/documents), matching the "ROUTE CARD" paper form
-- (Doc No: PRD/R/02) — OC number/date, Customer Name/code, Product
-- description/code, Expected delivery/Completed date, Team, Route card
-- No, the process table (S.no, Process Name, Process date Start/End,
-- Process qty, Processed By, Machine Number, Accepted Qty, Rej Qty,
-- Inspected by, Remarks), Signature, Invoice no, Inv date.
--
-- Purely additive — does NOT touch the existing `route_cards` table
-- (scripts/047_documents.sql) which backs the separate quick-entry
-- "PRD-R-02 Route Card" option in the Documents > Transaction Forms
-- dropdown. That form/table is left completely untouched.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.route_card_sheets (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's own
  -- reference — the printed form itself has no title field.
  title                  TEXT,
  doc_no                 TEXT NOT NULL DEFAULT 'PRD/R/02',
  rev_no                 TEXT NOT NULL DEFAULT '00',
  rev_date               TEXT NOT NULL DEFAULT '01.12.2022',

  oc_number              TEXT,
  oc_date                TEXT,
  customer_name          TEXT,
  customer_code          TEXT,
  product_description    TEXT,
  product_code           TEXT,
  expected_delivery_date TEXT,
  completed_date         TEXT,
  team                   TEXT,
  route_card_no          TEXT,

  signature              TEXT,
  invoice_no             TEXT,
  inv_date               TEXT,

  -- Flat list — every row is one process step, stored as JSONB so a sheet
  -- can hold any number of rows. Shape:
  --   [ { "process_name": "...", "start_date": "...", "end_date": "...",
  --       "process_qty": "...", "processed_by": "...", "machine_number": "...",
  --       "accepted_qty": "...", "rej_qty": "...", "inspected_by": "...",
  --       "remarks": "..." } ]
  rows                   JSONB NOT NULL DEFAULT '[]'::jsonb,

  created_by             UUID REFERENCES auth.users(id),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_route_card_sheets_created_at
  ON public.route_card_sheets(created_at DESC);

ALTER TABLE public.route_card_sheets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "route_card_sheets_select_authenticated" ON public.route_card_sheets
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "route_card_sheets_insert_authenticated" ON public.route_card_sheets
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "route_card_sheets_update_authenticated" ON public.route_card_sheets
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS route_card_sheets_updated_at ON public.route_card_sheets;
CREATE TRIGGER route_card_sheets_updated_at
  BEFORE UPDATE ON public.route_card_sheets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
