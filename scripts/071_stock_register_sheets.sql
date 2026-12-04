-- ============================================================
-- Vithram Operating System - STR/R/01 Stock Register Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "STR-R-01 Stock Register" tab in Documents
-- (/dashboard/documents), matching the "STOCK REGISTER" paper form
-- (Doc No: STR/R/01) — Item Desc / U.O.M. / MSL header block, then a
-- table of Date, Opening Balance, GRN No., RECEIPT (Batch No., Quantity),
-- ISSUE (Ref.#, Quantity), Closing Balance, Sign., Remarks, plus
-- Prepared By / Reviewed By / Approved By footer.
--
-- Purely additive — does NOT touch the existing `stock_register` /
-- reference-data table backing the separate "STR-R-01 Stock Register"
-- option in the Documents > Reference Data dropdown
-- (components/screens/reference-data/StockRegisterReference.tsx). That
-- read-only master-data view is left completely untouched; this new
-- table backs its own editable/saveable "form" tab instead.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.stock_register_sheets (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's own
  -- reference — the printed form itself has no title field.
  title        TEXT,
  doc_no       TEXT NOT NULL DEFAULT 'STR/R/01',
  rev_no       TEXT NOT NULL DEFAULT '00',
  rev_date     TEXT NOT NULL DEFAULT '18.05.2023',

  item_desc    TEXT,
  uom          TEXT,
  msl          TEXT,

  prepared_by  TEXT,
  reviewed_by  TEXT,
  approved_by  TEXT,

  -- Flat list — every row is one stock movement entry, stored as JSONB so
  -- a sheet can hold any number of rows. Shape:
  --   [ { "date": "...", "opening_balance": "...", "grn_no": "...",
  --       "receipt_batch_no": "...", "receipt_quantity": "...",
  --       "issue_ref_no": "...", "issue_quantity": "...",
  --       "closing_balance": "...", "sign": "...", "remarks": "..." } ]
  rows         JSONB NOT NULL DEFAULT '[]'::jsonb,

  created_by   UUID REFERENCES auth.users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stock_register_sheets_created_at
  ON public.stock_register_sheets(created_at DESC);

ALTER TABLE public.stock_register_sheets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "stock_register_sheets_select_authenticated" ON public.stock_register_sheets
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "stock_register_sheets_insert_authenticated" ON public.stock_register_sheets
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "stock_register_sheets_update_authenticated" ON public.stock_register_sheets
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS stock_register_sheets_updated_at ON public.stock_register_sheets;
CREATE TRIGGER stock_register_sheets_updated_at
  BEFORE UPDATE ON public.stock_register_sheets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
