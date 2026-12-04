-- ============================================================
-- Vithram Operating System - DES/D/01 List of Standards Schema
-- Run this manually in your Supabase SQL editor.
--
-- Backs the new "DES-D-01 List of Standards" tab in Documents
-- (/dashboard/documents), matching the "LIST OF STANDARDS" paper form
-- (Doc No: DES/D/01) — Sr. No., Title of Standard, Code, Version, Rev No,
-- Rev date, Remarks.
--
-- Purely additive — does not touch any existing table or screen.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.list_of_standards_reports (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Optional free-text label shown alongside the banner for the user's own
  -- reference — the printed form itself has no title field.
  title        TEXT,
  doc_no       TEXT NOT NULL DEFAULT 'DES/D/01',
  rev_no       TEXT NOT NULL DEFAULT '00',
  rev_date     TEXT NOT NULL DEFAULT '05.05.2023',

  -- Flat list — every row is one standard entry, stored as JSONB so a
  -- sheet can hold any number of rows. Shape:
  --   [ { "title_of_standard": "...", "code": "...", "version": "...",
  --       "rev_no": "...", "rev_date": "...", "remarks": "..." } ]
  rows         JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Shared "Link to Order" selector used by every report tab in Documents
  -- Hub (excluding Transaction Forms and Reference Data). NULL = standalone.
  order_id     UUID REFERENCES public.orders(id) ON DELETE SET NULL,

  created_by   UUID REFERENCES auth.users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_list_of_standards_reports_created_at
  ON public.list_of_standards_reports(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_list_of_standards_reports_order_id
  ON public.list_of_standards_reports(order_id);

ALTER TABLE public.list_of_standards_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "list_of_standards_reports_select_authenticated" ON public.list_of_standards_reports
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "list_of_standards_reports_insert_authenticated" ON public.list_of_standards_reports
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "list_of_standards_reports_update_authenticated" ON public.list_of_standards_reports
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Reuses the shared updated_at trigger function created in 002_orders_schema.sql
DROP TRIGGER IF EXISTS list_of_standards_reports_updated_at ON public.list_of_standards_reports;
CREATE TRIGGER list_of_standards_reports_updated_at
  BEFORE UPDATE ON public.list_of_standards_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
