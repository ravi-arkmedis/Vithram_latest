-- ============================================================
-- Vithram Operating System - PRD/R/04 Welding Log Sheet Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "PRD-R-04 Welding Log Sheet" tab in Documents
-- (/dashboard/documents), matching the "WELDING LOG SHEET" paper form
-- (Doc No: PRD/R/04) — Date, Start Time, Item, Mate Grade, Qty, Type of
-- Welding, Weld Rod Size (MM), Current (AMPS), Voltage (VOLTS), End Time,
-- Welder Name, plus Prepared By / Approved By footer.
--
-- Purely additive — does NOT touch the existing `welding_logs` table
-- (scripts/047_documents.sql) which backs the separate quick-entry
-- "Welding Log" option in the Documents > Transaction Forms dropdown.
-- That form/table is left completely untouched.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.welding_log_sheets (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's own
  -- reference — the printed form itself has no title field.
  title        TEXT,
  doc_no       TEXT NOT NULL DEFAULT 'PRD/R/04',
  rev_no       TEXT NOT NULL DEFAULT '00',
  rev_date     TEXT NOT NULL DEFAULT '01.12.2022',

  prepared_by  TEXT,
  approved_by  TEXT,

  -- Flat list — every row is one welding log entry, stored as JSONB so a
  -- sheet can hold any number of rows. Shape:
  --   [ { "date": "...", "start_time": "...", "item": "...",
  --       "mate_grade": "...", "qty": "...", "type_of_welding": "...",
  --       "weld_rod_size": "...", "current_amps": "...",
  --       "voltage_volts": "...", "end_time": "...", "welder_name": "..." } ]
  rows         JSONB NOT NULL DEFAULT '[]'::jsonb,

  created_by   UUID REFERENCES auth.users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_welding_log_sheets_created_at
  ON public.welding_log_sheets(created_at DESC);

ALTER TABLE public.welding_log_sheets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "welding_log_sheets_select_authenticated" ON public.welding_log_sheets
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "welding_log_sheets_insert_authenticated" ON public.welding_log_sheets
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "welding_log_sheets_update_authenticated" ON public.welding_log_sheets
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS welding_log_sheets_updated_at ON public.welding_log_sheets;
CREATE TRIGGER welding_log_sheets_updated_at
  BEFORE UPDATE ON public.welding_log_sheets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
